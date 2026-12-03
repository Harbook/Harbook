"use client";

import { useCallback, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import { useAutosave, type AutosaveResponse } from "@/hooks/use-autosave";

export interface DraftSummary {
  id: string;
  type: "ARTICLE" | "BOOK" | "POST";
  title: string;
  excerpt: string | null;
  coverImageUrl: string | null;
  categoryId: string | null;
  category: { id: string; slug: string; name: string } | null;
  wordCount: number;
  settings: Record<string, unknown>;
  lastSavedAt: string;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  tags: Array<{ id: string; slug: string; name: string }>;
  article: { id: string; slug: string; status: string } | null;
  book: { id: string; slug: string; status: string } | null;
}

export interface DraftDetail extends DraftSummary {
  content: unknown;
  contentText: string;
}

export interface DraftListQuery {
  page?: number;
  pageSize?: number;
  type?: "ARTICLE" | "BOOK" | "POST";
  q?: string;
  sort?: "updated" | "created" | "title";
}

export interface PublishOptions {
  access?: "FREE" | "PAID" | "SUBSCRIBERS";
  priceCents?: number;
  currencyCode?: string;
  categoryId?: string | null;
  excerpt?: string | null;
  coverImageUrl?: string | null;
  tags?: string[];
}

const DRAFTS_KEY = ["editor", "drafts"] as const;

export function useDrafts(query: DraftListQuery = {}) {
  const queryClient = useQueryClient();

  const list = useQuery({
    queryKey: [...DRAFTS_KEY, query],
    queryFn: () => api.getPage<DraftSummary>("/editor/drafts", { query: { ...query } }),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: DRAFTS_KEY });

  const create = useMutation({
    mutationFn: (input: { type?: "ARTICLE" | "BOOK" | "POST"; title?: string }) =>
      api.post<{ draft: DraftDetail }>("/editor/drafts", input).then((data) => data.draft),
    onSuccess: invalidate,
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.del(`/editor/drafts/${id}`),
    onSuccess: invalidate,
  });

  return {
    drafts: list.data?.items ?? [],
    meta: list.data?.meta,
    isLoading: list.isLoading,
    isError: list.isError,
    refetch: list.refetch,
    createDraft: create.mutateAsync,
    isCreating: create.isPending,
    deleteDraft: remove.mutateAsync,
    isDeleting: remove.isPending,
  };
}

export function useEditorDraft(draftId: string | null) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [content, setContent] = useState<unknown>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const detail = useQuery({
    queryKey: ["editor", "draft", draftId],
    queryFn: () =>
      api.get<{ draft: DraftDetail }>(`/editor/drafts/${draftId}`).then((data) => data.draft),
    enabled: Boolean(draftId),
    refetchOnMount: "always",
  });

  useEffect(() => {
    if (!detail.data) return;
    setTitle(detail.data.title);
    setContent(detail.data.content);
    setUpdatedAt(detail.data.updatedAt);
    setLoaded(true);
  }, [detail.data]);

  const onSaved = useCallback(
    (result: AutosaveResponse) => {
      setUpdatedAt(result.updatedAt);
      queryClient.setQueryData<{ draft: DraftDetail }>(["editor", "draft", draftId], (previous) =>
        previous
          ? {
              draft: {
                ...previous.draft,
                wordCount: result.wordCount,
                lastSavedAt: result.savedAt,
                updatedAt: result.updatedAt,
              },
            }
          : previous,
      );
      void queryClient.invalidateQueries({ queryKey: DRAFTS_KEY });
    },
    [draftId, queryClient],
  );

  const autosave = useAutosave({
    draftId,
    content,
    title,
    updatedAt,
    enabled: loaded && detail.isSuccess,
    onSaved,
  });

  const publish = useMutation({
    mutationFn: (options: PublishOptions) =>
      api.post<{ targetType: "ARTICLE" | "BOOK"; content: { id: string; slug: string } }>(
        `/editor/drafts/${draftId}/publish`,
        options,
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: DRAFTS_KEY });
      void queryClient.invalidateQueries({ queryKey: ["editor", "draft", draftId] });
    },
  });

  const snapshot = useMutation({
    mutationFn: (note?: string) =>
      api.post<{ version: { version: number } }>(`/editor/drafts/${draftId}/snapshot`, { note }),
  });

  const restore = useMutation({
    mutationFn: (version: number) =>
      api
        .post<{ draft: DraftDetail }>(`/editor/drafts/${draftId}/versions`, { version })
        .then((data) => data.draft),
    onSuccess: (draft) => {
      setTitle(draft.title);
      setContent(draft.content);
      setUpdatedAt(draft.updatedAt);
      autosave.acknowledge(draft.updatedAt);
      queryClient.setQueryData(["editor", "draft", draftId], { draft });
    },
  });

  const reload = useCallback(async () => {
    const result = await detail.refetch();
    if (result.data) {
      setTitle(result.data.title);
      setContent(result.data.content);
      setUpdatedAt(result.data.updatedAt);
      autosave.acknowledge(result.data.updatedAt);
    }
  }, [detail, autosave]);

  return {
    draft: detail.data,
    isLoading: detail.isLoading,
    isError: detail.isError,
    title,
    setTitle,
    content,
    setContent,
    wordCount: autosave.wordCount ?? detail.data?.wordCount ?? 0,
    autosave,
    reload,
    publish: publish.mutateAsync,
    isPublishing: publish.isPending,
    snapshot: snapshot.mutateAsync,
    isSnapshotting: snapshot.isPending,
    restore: restore.mutateAsync,
    isRestoring: restore.isPending,
  };
}

export function useDraftVersions(draftId: string | null, page = 1, pageSize = 20) {
  return useQuery({
    queryKey: ["editor", "versions", draftId, page, pageSize],
    queryFn: async () => {
      const response = await api.getPage<{
        id: string;
        version: number;
        wordCount: number;
        note: string | null;
        createdAt: string;
        createdBy: {
          id: string;
          username: string;
          name: string | null;
          avatarUrl: string | null;
        } | null;
      }>(`/editor/drafts/${draftId}/versions`, { query: { page, pageSize } });

      // BULLETPROOF FIX: Ensure items is always an array
      return {
        ...response,
        items: response.items ?? [],
      };
    },
    enabled: Boolean(draftId),
  });
}
