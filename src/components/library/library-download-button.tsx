"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CheckCircle2, Download, Loader2 } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

export interface LibraryDownloadButtonProps {
  targetType: "ARTICLE" | "BOOK";
  targetId: string;
  formats?: string[];
  showFormatPicker?: boolean;
  size?: "sm" | "md" | "lg";
  variant?: "outline" | "default" | "secondary" | "ghost";
  className?: string;
}

type Phase = "idle" | "queueing" | "processing" | "done" | "error";

interface DownloadResponse {
  jobId: string;
  downloadUrl: string;
  filename: string;
}

interface JobStatusResponse {
  status: string;
  fileUrl: string | null;
}

const POLL_INTERVAL_MS = 2000;
const MAX_POLLS = 45; // 90 seconds ceiling

/**
 * Uses a detached anchor instead of window.location.assign so the reader
 * never navigates away from the page they are reading.
 */
function saveFile(url: string, filename?: string): void {
  const link = document.createElement("a");
  link.href = url;
  if (filename) link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Queues an export job for content the viewer owns, then polls until the
 * file is ready. Reused by the library grid, the book reader and the
 * article reader so the download behaviour stays identical everywhere.
 */
export function LibraryDownloadButton({
  targetType,
  targetId,
  formats = ["PDF", "EPUB", "DOCX"],
  showFormatPicker = true,
  size = "sm",
  variant = "outline",
  className,
}: LibraryDownloadButtonProps) {
  const t = useTranslations("library");
  const locale = useLocale();
  const toast = useToast();

  const [phase, setPhase] = useState<Phase>("idle");
  const [format, setFormat] = useState(formats[0] ?? "PDF");
  const alive = useRef(true);

  // Stop polling once the card unmounts (page change, filter change).
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const busy = phase === "queueing" || phase === "processing";

  const start = useCallback(async () => {
    setPhase("queueing");
    try {
      const result = await api.post<DownloadResponse>(
        `/library/${targetType}/${targetId}/download`,
        { format, locale },
      );

      // Cached job: the file already exists.
      if (result.downloadUrl) {
        saveFile(result.downloadUrl, result.filename);
        if (alive.current) setPhase("done");
        return;
      }

      if (alive.current) setPhase("processing");

      for (let attempt = 0; attempt < MAX_POLLS; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
        if (!alive.current) return;

        const job = await api.get<JobStatusResponse>(`/exports/${result.jobId}`);

        if (job.status === "COMPLETED" && job.fileUrl) {
          saveFile(job.fileUrl, result.filename);
          if (alive.current) setPhase("done");
          return;
        }
        if (job.status === "FAILED") {
          throw new Error("Export failed");
        }
      }

      throw new Error("Download timed out");
    } catch (error) {
      if (!alive.current) return;
      setPhase("error");
      toast.error(
        t("downloadFailed"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    }
  }, [format, locale, targetId, targetType, t, toast]);

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      {showFormatPicker && formats.length > 1 && (
        <select
          value={format}
          onChange={(event) => setFormat(event.target.value)}
          disabled={busy}
          aria-label={t("downloadFormat")}
          className="h-9 rounded-md border bg-background px-2 text-xs"
        >
          {formats.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      )}

      <Button
        size={size}
        variant={variant}
        disabled={busy}
        onClick={() => void start()}
        className="gap-1.5"
      >
        {busy ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            {phase === "queueing" ? t("queueing") : t("processing")}
          </>
        ) : phase === "done" ? (
          <>
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            {t("downloaded")}
          </>
        ) : phase === "error" ? (
          t("retryDownload")
        ) : (
          <>
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {t("download")}
          </>
        )}
      </Button>
    </div>
  );
}