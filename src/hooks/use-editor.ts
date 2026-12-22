"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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

/**
 * Query key for a single draft.
 *
 * IMPORTANT: the queryFn below unwraps the API envelope, so the cache holds a
 * plain `DraftDetail` (NOT `{ draft: DraftDetail }`). Every `setQueryData` call
 * for this key must write the same unwrapped shape, otherwise consumers receive
 * an object whose `id`, `title`, `content` and `tags` are all undefined.
 */
const draftKey = (id: string | null) => ["editor", "draft", id] as const;

/**
 * Guarantees that array/object fields are always usable by the UI, even if a
 * future API change omits them. This is a safety net, not a substitute for
 * keeping the cache shape correct.
 */
function normalizeDraft(draft: DraftDetail): DraftDetail {
  return {
    ...draft,
    tags: Array.isArray(draft.tags) ? draft.tags : [],
    settings: draft.settings ?? {},
  };
}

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
    queryKey: draftKey(draftId),
    queryFn: () =>
      api
        .get<{ draft: DraftDetail }>(`/editor/drafts/${draftId}`)
        .then((data) => normalizeDraft(data.draft)),
    enabled: Boolean(draftId),
    refetchOnMount: "always",
  });

  /**
   * CHANGE (published-editing): the URL may carry a Book/Article id. Once the
   * query resolves, `detail.data.id` is the REAL draft id. Every write
   * operation (autosave, publish, snapshot, restore) must target that real id
   * so it never depends on id-resolution fallbacks. Cache keys stay on the
   * URL id so refetch/reload keep working.
   */
  const activeId = detail.data?.id ?? draftId;

  /**
   * Seed the local editor state once per draft id.
   *
   * The previous implementation re-seeded on every `detail.data` identity
   * change. Because autosave patches the cache after each save, that reset the
   * title and content while the user was typing, which caused data loss and an
   * autosave feedback loop. External updates (reload / version restore) now go
   * through `applyServerDraft` explicitly instead.
   */
  const seededIdRef = useRef<string | null>(null);
  useEffect(() => {
    const data = detail.data;
    if (!data?.id) return;
    if (seededIdRef.current === data.id) return;
    seededIdRef.current = data.id;
    setTitle(data.title ?? "");
    setContent(data.content ?? null);
    setUpdatedAt(data.updatedAt);
    setLoaded(true);
  }, [detail.data]);

  const onSaved = useCallback(
    (result: AutosaveResponse) => {
      setUpdatedAt(result.updatedAt);

      // Patch the unwrapped DraftDetail. Writing `{ draft: ... }` here used to
      // corrupt the cache and crash every consumer reading `draft.tags`.
      queryClient.setQueryData<DraftDetail>(draftKey(draftId), (previous) =>
        previous
          ? {
              ...previous,
              wordCount: result.wordCount,
              lastSavedAt: result.savedAt,
              updatedAt: result.updatedAt,
            }
          : previous,
      );

      // The server creates an automatic snapshot every N saves.
      if (result.snapshotVersion != null) {
        void queryClient.invalidateQueries({ queryKey: ["editor", "versions", draftId] });
      }

      void queryClient.invalidateQueries({ queryKey: DRAFTS_KEY });
    },
    [draftId, queryClient],
  );

  const autosave = useAutosave({
    draftId: activeId, // CHANGE (published-editing): always the resolved draft id.
    content,
    title,
    updatedAt,
    enabled: loaded && detail.isSuccess,
    onSaved,
  });

  const acknowledgeAutosave = autosave.acknowledge;

  /**
   * Single entry point for applying a server response to the local draft.
   *
   * It keeps three things in sync:
   * 1. the query cache (unwrapped DraftDetail),
   * 2. the optimistic-concurrency token used by autosave,
   * 3. optionally the editor state (only for reload / restore).
   *
   * Any mutation that bumps `updatedAt` on the server (for example the metadata
   * PATCH in DraftForm) must call this, otherwise the next autosave sends a
   * stale `expectedUpdatedAt` and the server answers with 409 CONFLICT.
   */
  const applyServerDraft = useCallback(
    (next: DraftDetail, options?: { reseed?: boolean }) => {
      const safe = normalizeDraft(next);
      queryClient.setQueryData<DraftDetail>(draftKey(draftId), safe);
      setUpdatedAt(safe.updatedAt);
      acknowledgeAutosave(safe.updatedAt);
      if (options?.reseed) {
        setTitle(safe.title ?? "");
        setContent(safe.content ?? null);
      }
    },
    [draftId, queryClient, acknowledgeAutosave],
  );

  const publish = useMutation({
    mutationFn: (options: PublishOptions) =>
      api.post<{ targetType: "ARTICLE" | "BOOK"; content: { id: string; slug: string } }>(
        `/editor/drafts/${activeId}/publish`, // CHANGE (published-editing): resolved id.
        options,
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: DRAFTS_KEY });
      void queryClient.invalidateQueries({ queryKey: draftKey(draftId) });
    },
  });

  const snapshot = useMutation({
    mutationFn: (note?: string) =>
      api.post<{ version: { version: number } }>(`/editor/drafts/${activeId}/snapshot`, { note }), // CHANGE: resolved id.
  });

  const restore = useMutation({
    mutationFn: (version: number) =>
      api
        .post<{ draft: DraftDetail }>(`/editor/drafts/${activeId}/versions`, { version }) // CHANGE: resolved id.
        .then((data) => data.draft),
    onSuccess: (draft) => applyServerDraft(draft, { reseed: true }),
  });

  const refetchDetail = detail.refetch;
  const reload = useCallback(async () => {
    const result = await refetchDetail();
    if (result.data) applyServerDraft(result.data, { reseed: true });
    void queryClient.invalidateQueries({ queryKey: DRAFTS_KEY });
  }, [refetchDetail, applyServerDraft, queryClient]);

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
    applyServerDraft,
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

      // Keep `items` iterable so the list can never crash on a missing array.
      return { ...response, items: response.items ?? [] };
    },
    enabled: Boolean(draftId),
  });
}
