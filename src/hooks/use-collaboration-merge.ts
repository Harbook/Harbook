"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiClientError } from "@/lib/api-client";
import { AUTOSAVE_DEBOUNCE_MS } from "@/config/constants";
import type { AutosaveStatus } from "@/hooks/use-autosave";
import type { UserRef } from "@/hooks/use-collaboration";

export interface BranchRow {
  id: string;
  name: string;
  title: string | null;
  status: string;
  wordCount: number;
  chapterId: string | null;
  articleId: string | null;
  document: { kind: "CHAPTER" | "ARTICLE"; id: string; title: string } | null;
  baseUpdatedAt: string;
  updatedAt: string;
  createdAt: string;
  createdBy: UserRef;
  mergeRequest: { id: string; number: number; status: string } | null;
}

export interface BranchDetail extends BranchRow {
  content: unknown;
  contentText: string;
  targetTitle: string;
  targetUpdatedAt: string;
  targetChanged: boolean;
  canEdit: boolean;
  canSubmit: boolean;
  capabilities: string[];
}

export interface MergeRequestRow {
  id: string;
  number: number;
  title: string;
  description: string | null;
  status: string;
  requiredApprovals: number;
  approvals: number;
  approvalsSatisfied: boolean;
  changesRequested: number;
  conflictCount: number;
  baseUpdatedAt: string;
  mergedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
  author: UserRef;
  mergedBy: UserRef | null;
  branch: {
    id: string;
    name: string;
    title: string | null;
    status: string;
    wordCount: number;
    document: { kind: "CHAPTER" | "ARTICLE"; id: string; title: string } | null;
  };
  reviewers: UserRef[];
  decisions: Array<{ decision: string; note: string | null; reviewer: UserRef; updatedAt: string }>;
}

export interface DiffBlock {
  key: string;
  type: string;
  text: string;
  node?: unknown;
}
export interface BlockChange {
  op: "added" | "removed" | "modified" | "moved" | "unchanged";
  blockKey: string;
  before?: DiffBlock;
  after?: DiffBlock;
}
export interface DocumentDiff {
  changes: BlockChange[];
  stats: { added: number; removed: number; modified: number; moved: number; unchanged: number };
}

export interface ConflictRow {
  blockKey: string;
  baseText: string | null;
  oursText: string | null;
  theirsText: string | null;
  oursNode: unknown;
  theirsNode: unknown;
  resolution: "UNRESOLVED" | "TAKE_OURS" | "TAKE_THEIRS" | "MANUAL";
  resolvedNode: unknown;
  resolvedAt: string | null;
}

export interface MergeRequestDetail {
  mergeRequest: MergeRequestRow;
  target: { kind: "CHAPTER" | "ARTICLE"; id: string; title: string; updatedAt: string };
  targetChanged: boolean;
  branchTitle: string | null;
  diff: DocumentDiff;
  titleChange: { before: string; after: string } | null;
  conflicts: ConflictRow[];
  clean: boolean;
  viewer: {
    isAuthor: boolean;
    canReview: boolean;
    canMerge: boolean;
    canResolve: boolean;
    canClose: boolean;
    canReopen: boolean;
    selfApprovalBlocked: boolean;
  };
}

const branchesKey = (id: string) => ["collaboration", "branches", id] as const;
const branchKey = (id: string, branchId: string) =>
  ["collaboration", "branch", id, branchId] as const;
const mrsKey = (id: string) => ["collaboration", "merge-requests", id] as const;
const mrKey = (id: string, mrId: string) => ["collaboration", "merge-request", id, mrId] as const;

export function useBranches(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: branchesKey(workspaceId),
    queryFn: () => api.getAll<BranchRow>(`/collaboration/workspaces/${workspaceId}/branches`),
    enabled,
  });
}

export function useBranch(workspaceId: string, branchId: string) {
  return useQuery({
    queryKey: branchKey(workspaceId, branchId),
    queryFn: () =>
      api
        .get<{ branch: BranchDetail }>(
          `/collaboration/workspaces/${workspaceId}/branches/${branchId}`,
        )
        .then((d) => d.branch),
    refetchOnMount: "always",
  });
}

export function useMergeRequests(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: mrsKey(workspaceId),
    queryFn: () =>
      api.getAll<MergeRequestRow>(`/collaboration/workspaces/${workspaceId}/merge-requests`),
    enabled,
  });
}

export function useMergeRequest(workspaceId: string, mrId: string) {
  return useQuery({
    queryKey: mrKey(workspaceId, mrId),
    queryFn: () =>
      api.get<MergeRequestDetail>(
        `/collaboration/workspaces/${workspaceId}/merge-requests/${mrId}`,
      ),
    refetchOnMount: "always",
  });
}

function useInvalidate(workspaceId: string) {
  const queryClient = useQueryClient();
  return useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: branchesKey(workspaceId) });
    void queryClient.invalidateQueries({ queryKey: mrsKey(workspaceId) });
    void queryClient.invalidateQueries({
      queryKey: ["collaboration", "merge-request", workspaceId],
    });
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "workspace", workspaceId] });
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "chapters", workspaceId] });
  }, [queryClient, workspaceId]);
}

export function useCreateBranch(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (input: { chapterId?: string; articleId?: string; name: string; title?: string }) =>
      api
        .post<{ branch: BranchRow }>(`/collaboration/workspaces/${workspaceId}/branches`, input)
        .then((d) => d.branch),
    onSuccess: invalidate,
  });
}

export function useAbandonBranch(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (branchId: string) =>
      api.del(`/collaboration/workspaces/${workspaceId}/branches/${branchId}`),
    onSuccess: invalidate,
  });
}

export function useCreateMergeRequest(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (input: {
      branchId: string;
      title: string;
      description?: string;
      reviewerIds?: string[];
      draft?: boolean;
    }) =>
      api
        .post<{ mergeRequest: MergeRequestRow }>(
          `/collaboration/workspaces/${workspaceId}/merge-requests`,
          input,
        )
        .then((d) => d.mergeRequest),
    onSuccess: invalidate,
  });
}

export function useReviewMergeRequest(workspaceId: string, mrId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (input: {
      decision: "APPROVED" | "CHANGES_REQUESTED" | "REJECTED";
      note?: string;
    }) => api.post(`/collaboration/workspaces/${workspaceId}/merge-requests/${mrId}/review`, input),
    onSuccess: invalidate,
  });
}

export function useUpdateMergeRequest(workspaceId: string, mrId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (action: "OPEN" | "CLOSE" | "REOPEN") =>
      api.patch(`/collaboration/workspaces/${workspaceId}/merge-requests/${mrId}`, { action }),
    onSuccess: invalidate,
  });
}

export function useResolveConflict(workspaceId: string, mrId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (input: {
      blockKey: string;
      resolution: "TAKE_OURS" | "TAKE_THEIRS" | "MANUAL";
      node?: unknown;
    }) =>
      api.post(`/collaboration/workspaces/${workspaceId}/merge-requests/${mrId}/conflicts`, input),
    onSuccess: invalidate,
  });
}

export function useMergeMergeRequest(workspaceId: string, mrId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: () =>
      api.post<{ revisionVersion: number; published: boolean }>(
        `/collaboration/workspaces/${workspaceId}/merge-requests/${mrId}/merge`,
        {},
      ),
    onSuccess: invalidate,
  });
}

/** Debounced, conflict-aware autosave for a branch document. */
export function useBranchAutosave(options: {
  workspaceId: string;
  branchId: string;
  content: unknown;
  title: string;
  updatedAt: string | null;
  enabled: boolean;
}) {
  const { workspaceId, branchId, content, title, updatedAt, enabled } = options;
  const [status, setStatus] = useState<AutosaveStatus>("idle");
  const [wordCount, setWordCount] = useState<number | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef<Promise<void> | null>(null);
  const version = useRef<string | null>(updatedAt);
  const payload = useRef({ content, title });
  const lastSaved = useRef<string | null>(null);
  const seeded = useRef(false);
  const conflicted = useRef(false);

  payload.current = { content, title };
  const signature = useMemo(
    () =>
      content && typeof content === "object"
        ? JSON.stringify({ c: content, t: title.trim() })
        : null,
    [content, title],
  );

  useEffect(() => {
    version.current = updatedAt;
  }, [updatedAt]);
  useEffect(() => {
    if (!signature || seeded.current) return;
    seeded.current = true;
    lastSaved.current = signature;
  }, [signature]);

  const persist = useCallback(async () => {
    if (inFlight.current) {
      try {
        await inFlight.current;
      } catch {
        /* reported */
      }
    }
    if (conflicted.current) return;
    const current = payload.current;
    const sig =
      current.content && typeof current.content === "object"
        ? JSON.stringify({ c: current.content, t: current.title.trim() })
        : null;
    if (!sig || sig === lastSaved.current) {
      setStatus((previous) => (previous === "pending" ? "saved" : previous));
      return;
    }
    const task = (async () => {
      setStatus("saving");
      setError(null);
      try {
        const result = await api.patch<{ wordCount: number; savedAt: string; updatedAt: string }>(
          `/collaboration/workspaces/${workspaceId}/branches/${branchId}/content`,
          {
            content: current.content,
            ...(current.title.trim() ? { title: current.title.trim() } : {}),
            ...(version.current ? { expectedUpdatedAt: version.current } : {}),
          },
          { timeoutMs: 20_000 },
        );
        version.current = result.updatedAt;
        lastSaved.current = sig;
        setWordCount(result.wordCount);
        setLastSavedAt(result.savedAt);
        setStatus("saved");
      } catch (caught) {
        if (caught instanceof ApiClientError && caught.code === "CONFLICT") {
          conflicted.current = true;
          setStatus("conflict");
          setError(caught.message);
        } else {
          setStatus("error");
          setError(caught instanceof ApiClientError ? caught.message : "Autosave failed");
        }
      }
    })();
    inFlight.current = task;
    try {
      await task;
    } finally {
      inFlight.current = null;
    }
  }, [workspaceId, branchId]);

  useEffect(() => {
    if (!enabled || !signature || conflicted.current) return;
    if (signature === lastSaved.current) return;
    setStatus("pending");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void persist(), AUTOSAVE_DEBOUNCE_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [enabled, signature, persist]);

  const saveNow = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    await persist();
  }, [persist]);

  const acknowledge = useCallback((next: string) => {
    version.current = next;
    conflicted.current = false;
    setError(null);
  }, []);

  return { status, wordCount, lastSavedAt, error, saveNow, acknowledge };
}
