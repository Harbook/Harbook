"use client";

import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type { UserRef } from "@/hooks/use-collaboration";

export interface DiscussionComment {
  id: string;
  body: string;
  deleted: boolean;
  likeCount: number;
  parentId: string | null;
  replyCount: number;
  viewerLiked: boolean;
  createdAt: string;
  updatedAt: string;
  author: UserRef;
}

export interface DiscussionThreadSummary {
  id: string;
  channelId: string | null;
  chapterId: string | null;
  chapterTitle: string | null;
  resolvedAt: string | null;
  resolvedBy: UserRef | null;
  outdated: boolean;
  createdAt: string;
  updatedAt: string;
  comment: DiscussionComment;
}

export interface DiscussionThreadDetail {
  id: string;
  chapterId: string | null;
  chapterTitle: string | null;
  resolvedAt: string | null;
  outdated: boolean;
  canResolve: boolean;
  canModerate: boolean;
  comment: DiscussionComment;
  replies: DiscussionComment[];
}

export interface DiscussionChannel {
  id: string;
  key: string;
  name: string;
  description: string | null;
  postCapability: string | null;
  threadCount: number;
  canPost: boolean;
}

export interface MentionableMember extends UserRef {
  role: string;
}

export interface MyMention {
  id: string;
  workspaceId: string;
  projectTitle: string | null;
  mergeRequestId: string | null;
  threadId: string | null;
  chapterId: string | null;
  createdAt: string;
  comment: DiscussionComment;
}

const channelsKey = (id: string) => ["collaboration", "channels", id] as const;
const threadsKey = (id: string, scope: string, state: string) =>
  ["collaboration", "threads", id, scope, state] as const;
const threadKey = (id: string, threadId: string) =>
  ["collaboration", "thread", id, threadId] as const;

export function useDiscussionChannels(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: channelsKey(workspaceId),
    queryFn: () =>
      api.get<{ channels: DiscussionChannel[]; allowEveryoneMention: boolean }>(
        `/collaboration/workspaces/${workspaceId}/channels`,
      ),
    enabled,
  });
}

export function useDiscussionThreads(
  workspaceId: string,
  scope: { channelId?: string; chapterId?: string },
  state: "open" | "resolved" | "all",
  enabled = true,
) {
  const scopeKey = scope.channelId ?? scope.chapterId ?? "none";
  return useQuery({
    queryKey: threadsKey(workspaceId, scopeKey, state),
    queryFn: () =>
      api.getPage<DiscussionThreadSummary>(`/collaboration/workspaces/${workspaceId}/discussions`, {
        query: { ...scope, state, pageSize: 20 },
      }),
    enabled: enabled && Boolean(scope.channelId || scope.chapterId),
  });
}

export function useDiscussionThread(workspaceId: string, threadId: string | null) {
  return useQuery({
    queryKey: threadKey(workspaceId, threadId ?? ""),
    queryFn: () =>
      api
        .get<{ thread: DiscussionThreadDetail }>(
          `/collaboration/workspaces/${workspaceId}/discussions/${threadId}`,
        )
        .then((d) => d.thread),
    enabled: Boolean(threadId),
  });
}

export function useMentionables(workspaceId: string, q: string, enabled: boolean) {
  return useQuery({
    queryKey: ["collaboration", "mentionables", workspaceId, q],
    queryFn: () =>
      api.get<{ members: MentionableMember[]; allowEveryone: boolean }>(
        `/collaboration/workspaces/${workspaceId}/mentions`,
        { query: { q: q || undefined } },
      ),
    enabled,
    staleTime: 30_000,
  });
}

export function useMyMentions() {
  return useQuery({
    queryKey: ["collaboration", "my-mentions"],
    queryFn: () => api.getPage<MyMention>("/collaboration/mentions", { query: { pageSize: 5 } }),
  });
}

function useInvalidate(workspaceId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    (threadId?: string) => {
      void queryClient.invalidateQueries({ queryKey: ["collaboration", "threads", workspaceId] });
      void queryClient.invalidateQueries({ queryKey: channelsKey(workspaceId) });
      void queryClient.invalidateQueries({ queryKey: ["collaboration", "workspace", workspaceId] });
      void queryClient.invalidateQueries({ queryKey: ["collaboration", "my-mentions"] });
      if (threadId)
        void queryClient.invalidateQueries({ queryKey: threadKey(workspaceId, threadId) });
    },
    [queryClient, workspaceId],
  );
}

export function useCreateThread(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (input: { channelId?: string; chapterId?: string; body: string }) =>
      api.post<{ threadId: string }>(`/collaboration/workspaces/${workspaceId}/discussions`, input),
    onSuccess: () => invalidate(),
  });
}

export function useReplyToThread(workspaceId: string, threadId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (body: string) =>
      api.post(`/collaboration/workspaces/${workspaceId}/discussions/${threadId}/comments`, {
        body,
      }),
    onSuccess: () => invalidate(threadId),
  });
}

export function useResolveThread(workspaceId: string, threadId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (resolved: boolean) =>
      api.post(`/collaboration/workspaces/${workspaceId}/discussions/${threadId}/resolve`, {
        resolved,
      }),
    onSuccess: () => invalidate(threadId),
  });
}

export function useEditDiscussionComment(workspaceId: string, threadId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (input: { commentId: string; body: string }) =>
      api.patch(`/collaboration/workspaces/${workspaceId}/comments/${input.commentId}`, {
        body: input.body,
      }),
    onSuccess: () => invalidate(threadId),
  });
}

export function useDeleteDiscussionComment(workspaceId: string, threadId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (commentId: string) =>
      api.del(`/collaboration/workspaces/${workspaceId}/comments/${commentId}`),
    onSuccess: () => invalidate(threadId),
  });
}

export function useToggleReaction(workspaceId: string, threadId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (commentId: string) =>
      api.post<{ liked: boolean; likeCount: number }>(
        `/collaboration/workspaces/${workspaceId}/comments/${commentId}/reaction`,
        {},
      ),
    onSuccess: () => invalidate(threadId),
  });
}
