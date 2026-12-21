"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiClientError } from "@/lib/api-client";
import { downloadFile, exportFilename } from "@/lib/pdf";

export type ExportFormat = "PDF" | "EPUB" | "DOCX";
export type ExportSource = "DRAFT" | "ARTICLE" | "BOOK";

export interface ExportOptions {
  pageSize: "A4" | "A5" | "LETTER" | "LEGAL" | "B5";
  marginMm: number;
  fontSizePt: number;
  lineHeight: number;
  fontFamily: "serif" | "sans" | "mono";
  includeToc: boolean;
  chapterBreaks: boolean;
  hyphenate: boolean;
}

export interface ExportJob {
  id: string;
  sourceType: ExportSource;
  sourceId: string;
  format: ExportFormat;
  status: "QUEUED" | "PROCESSING" | "COMPLETED" | "FAILED";
  fileUrl: string | null;
  downloadUrl?: string | null;
  fileSizeBytes: number | null;
  error: string | null;
  attempts: number;
  createdAt: string;
  completedAt: string | null;
}

const POLL_MS = 1500;
const MAX_POLLS = 80;

export function useExport(sourceType: ExportSource, sourceId: string, title: string) {
  const queryClient = useQueryClient();
  const [activeJob, setActiveJob] = useState<ExportJob | null>(null);
  const [downloading, setDownloading] = useState(false);
  const pollCount = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const history = useQuery({
    queryKey: ["exports", sourceType, sourceId],
    queryFn: () =>
      api
        .getPage<ExportJob>("/formatting/jobs", { query: { pageSize: 20 } })
        .then((page) => page.items.filter((job) => job.sourceId === sourceId)),
    staleTime: 15_000,
  });

  const stopPolling = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    pollCount.current = 0;
  }, []);

  useEffect(() => stopPolling, [stopPolling]);

  const poll = useCallback(
    (jobId: string) => {
      stopPolling();

      const tick = async () => {
        pollCount.current += 1;
        try {
          const { job } = await api.get<{ job: ExportJob }>(`/formatting/jobs/${jobId}`);
          setActiveJob(job);

          if (job.status === "COMPLETED" || job.status === "FAILED") {
            stopPolling();
            void queryClient.invalidateQueries({ queryKey: ["exports", sourceType, sourceId] });
            return;
          }
          if (pollCount.current >= MAX_POLLS) {
            stopPolling();
            return;
          }
          timer.current = setTimeout(tick, POLL_MS);
        } catch {
          stopPolling();
        }
      };

      timer.current = setTimeout(tick, POLL_MS);
    },
    [queryClient, sourceId, sourceType, stopPolling],
  );

  const start = useMutation({
    mutationFn: (payload: {
      format: ExportFormat;
      options: ExportOptions;
      force?: boolean;
      async?: boolean;
    }) =>
      api.post<{ job: ExportJob }>("/formatting/jobs", {
        sourceType,
        sourceId,
        format: payload.format,
        options: payload.options,
        force: payload.force,
        async: payload.async,
      }),
    onSuccess: ({ job }) => {
      setActiveJob(job);
      void queryClient.invalidateQueries({ queryKey: ["exports", sourceType, sourceId] });
      if (job.status === "QUEUED" || job.status === "PROCESSING") poll(job.id);
    },
  });

  const retry = useMutation({
    mutationFn: (jobId: string) => api.post<{ job: ExportJob }>(`/formatting/jobs/${jobId}`, {}),
    onSuccess: ({ job }) => {
      setActiveJob(job);
      if (job.status === "QUEUED" || job.status === "PROCESSING") poll(job.id);
      void queryClient.invalidateQueries({ queryKey: ["exports", sourceType, sourceId] });
    },
  });

  const remove = useMutation({
    mutationFn: (jobId: string) => api.del(`/formatting/jobs/${jobId}`),
    onSuccess: () => {
      setActiveJob(null);
      void queryClient.invalidateQueries({ queryKey: ["exports", sourceType, sourceId] });
    },
  });

  const download = useCallback(
    async (job: ExportJob) => {
      const url = job.downloadUrl ?? job.fileUrl;
      if (!url) throw new ApiClientError("NO_FILE", "This export has no file yet.", 400);
      setDownloading(true);
      try {
        await downloadFile(url, exportFilename(title, job.format));
      } finally {
        setDownloading(false);
      }
    },
    [title],
  );

  return {
    job: activeJob,
    history: history.data ?? [],
    historyLoading: history.isLoading,
    start: start.mutateAsync,
    starting: start.isPending,
    startError: start.error instanceof ApiClientError ? start.error.message : null,
    retry: retry.mutateAsync,
    retrying: retry.isPending,
    remove: remove.mutateAsync,
    download,
    downloading,
    reset: () => setActiveJob(null),
    busy: start.isPending || activeJob?.status === "QUEUED" || activeJob?.status === "PROCESSING",
  };
}
