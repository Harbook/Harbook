"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiClientError } from "@/lib/api-client";
import { AUTOSAVE_DEBOUNCE_MS } from "@/config/constants";
import type { AutosaveStatus } from "@/hooks/use-autosave";
import type { UserRef } from "@/hooks/use-collaboration";

export interface WorkspaceChapterRow {
  id: string;
  title: string;
  slug: string;
  orderIndex: number;
  status: string;
  workflowStatus: string;
  description: string | null;
  isFreePreview: boolean;
  wordCount: number;
  revisionCount: number;
  publishedAt: string | null;
  updatedAt: string;
  reviewers: Array<{ id: string; user: UserRef }>;
  assignments: Array<{
    id: string;
    status: string;
    priority: string;
    deadline: string | null;
    assignee: UserRef;
  }>;
}

export interface WorkspaceChapterDetail extends WorkspaceChapterRow {
  content: unknown;
  contentText: string;
  canEdit: boolean;
  capabilities: string[];
  members: Array<{ id: string; builtinRole: string; user: UserRef }>;
}

export interface AssignmentRow {
  id: string;
  title: string;
  description: string | null;
  deliverables: string | null;
  instructions: string | null;
  deadline: string | null;
  priority: string;
  status: string;
  submittedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  assignee: UserRef;
  assigner: UserRef;
  reviewer: UserRef | null;
  chapter: { id: string; title: string; orderIndex: number } | null;
  workspace?: { id: string; targetType: string; projectTitle: string | null };
}

export interface ChapterRevisionRow {
  id: string;
  version: number;
  wordCount: number;
  note: string | null;
  createdAt: string;
  createdBy: UserRef | null;
}

const chaptersKey = (id: string) => ["collaboration", "chapters", id] as const;
const chapterKey = (id: string, chapterId: string) =>
  ["collaboration", "chapter", id, chapterId] as const;
const assignmentsKey = (id: string) => ["collaboration", "assignments", id] as const;

export function useWorkspaceChapters(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: chaptersKey(workspaceId),
    queryFn: () =>
      api.getAll<WorkspaceChapterRow>(`/collaboration/workspaces/${workspaceId}/chapters`),
    enabled,
  });
}

export function useWorkspaceChapter(workspaceId: string, chapterId: string) {
  return useQuery({
    queryKey: chapterKey(workspaceId, chapterId),
    queryFn: () =>
      api
        .get<{ chapter: WorkspaceChapterDetail }>(
          `/collaboration/workspaces/${workspaceId}/chapters/${chapterId}`,
        )
        .then((d) => d.chapter),
    refetchOnMount: "always",
  });
}

export function useWorkspaceAssignments(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: assignmentsKey(workspaceId),
    queryFn: () =>
      api.getAll<AssignmentRow>(`/collaboration/workspaces/${workspaceId}/assignments`),
    enabled,
  });
}

export function useMyAssignments() {
  return useQuery({
    queryKey: ["collaboration", "my-assignments"],
    queryFn: () => api.getAll<AssignmentRow>("/collaboration/assignments"),
  });
}

export function useChapterRevisions(workspaceId: string, chapterId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["collaboration", "revisions", workspaceId, chapterId],
    queryFn: () =>
      api.getAll<ChapterRevisionRow>(
        `/collaboration/workspaces/${workspaceId}/chapters/${chapterId}/revisions`,
      ),
    enabled,
  });
}

function useInvalidate(workspaceId: string) {
  const queryClient = useQueryClient();
  return useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: chaptersKey(workspaceId) });
    void queryClient.invalidateQueries({ queryKey: assignmentsKey(workspaceId) });
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "workspace", workspaceId] });
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "my-assignments"] });
  }, [queryClient, workspaceId]);
}

export function useCreateChapter(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (input: { title: string; description?: string; isFreePreview?: boolean }) =>
      api.post<{ chapter: { id: string } }>(
        `/collaboration/workspaces/${workspaceId}/chapters`,
        input,
      ),
    onSuccess: invalidate,
  });
}

export function useUpdateChapter(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (input: {
      chapterId: string;
      workflowStatus?: string;
      title?: string;
      description?: string | null;
    }) =>
      api.patch(`/collaboration/workspaces/${workspaceId}/chapters/${input.chapterId}`, {
        ...(input.workflowStatus ? { workflowStatus: input.workflowStatus } : {}),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
      }),
    onSuccess: invalidate,
  });
}

export function useSetChapterReviewers(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (input: { chapterId: string; userIds: string[] }) =>
      api.put(`/collaboration/workspaces/${workspaceId}/chapters/${input.chapterId}/reviewers`, {
        userIds: input.userIds,
      }),
    onSuccess: invalidate,
  });
}

export function useArchiveChapter(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (chapterId: string) =>
      api.del(`/collaboration/workspaces/${workspaceId}/chapters/${chapterId}`),
    onSuccess: invalidate,
  });
}

export function useCreateAssignment(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (input: {
      chapterId?: string | null;
      assigneeId: string;
      reviewerId?: string | null;
      title: string;
      description?: string;
      deliverables?: string;
      instructions?: string;
      deadline?: string | null;
      priority?: string;
    }) => api.post(`/collaboration/workspaces/${workspaceId}/assignments`, input),
    onSuccess: invalidate,
  });
}

export function useTransitionAssignment(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (input: { assignmentId: string; status: string; note?: string }) =>
      api.post(
        `/collaboration/workspaces/${workspaceId}/assignments/${input.assignmentId}/status`,
        {
          status: input.status,
          note: input.note,
        },
      ),
    onSuccess: invalidate,
  });
}

export function useCancelAssignment(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (assignmentId: string) =>
      api.del(`/collaboration/workspaces/${workspaceId}/assignments/${assignmentId}`),
    onSuccess: invalidate,
  });
}

export function useSnapshotChapter(workspaceId: string, chapterId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (note?: string) =>
      api.post(`/collaboration/workspaces/${workspaceId}/chapters/${chapterId}/revisions`, {
        note,
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: ["collaboration", "revisions", workspaceId, chapterId],
      }),
  });
}

export function useRestoreChapterRevision(workspaceId: string, chapterId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (version: number) =>
      api
        .post<{
          chapter: { content: unknown; title: string; updatedAt: string; wordCount: number };
        }>(`/collaboration/workspaces/${workspaceId}/chapters/${chapterId}/revisions/restore`, {
          version,
        })
        .then((d) => d.chapter),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["collaboration", "revisions", workspaceId, chapterId],
      });
      void queryClient.invalidateQueries({ queryKey: chaptersKey(workspaceId) });
    },
  });
}

/**
 * Debounced, conflict-aware chapter autosave. Same contract as the drafts
 * editor: waits for in-flight saves, latches on 409, never loops on status.
 */
export function useChapterAutosave(options: {
  workspaceId: string;
  chapterId: string;
  content: unknown;
  title: string;
  updatedAt: string | null;
  enabled: boolean;
}) {
  const { workspaceId, chapterId, content, title, updatedAt, enabled } = options;
  const [status, setStatus] = useState<AutosaveStatus>("idle");
  const [wordCount, setWordCount] = useState<number | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(updatedAt);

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
    setToken(updatedAt);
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
      setStatus((p) => (p === "pending" ? "saved" : p));
      return;
    }
    const task = (async () => {
      setStatus("saving");
      setError(null);
      try {
        const result = await api.patch<{ wordCount: number; savedAt: string; updatedAt: string }>(
          `/collaboration/workspaces/${workspaceId}/chapters/${chapterId}/content`,
          {
            content: current.content,
            ...(current.title.trim() ? { title: current.title.trim() } : {}),
            ...(version.current ? { expectedUpdatedAt: version.current } : {}),
          },
          { timeoutMs: 20_000 },
        );
        version.current = result.updatedAt;
        setToken(result.updatedAt);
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
  }, [workspaceId, chapterId]);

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
    setToken(next);
    conflicted.current = false;
    setError(null);
  }, []);

  return { status, wordCount, lastSavedAt, error, saveNow, acknowledge, token };
}
