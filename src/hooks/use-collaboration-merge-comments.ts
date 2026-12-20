"use client";

import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type { UserRef } from "@/hooks/use-collaboration";

export interface MrComment {
  id: string;
  body: string;
  deleted: boolean;
  likeCount: number;
  parentId: string | null;
  viewerLiked: boolean;
  replyCount: number;
  blockKey: string | null;
  blockText: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  author: UserRef;
}

export interface MrCommentThread extends MrComment {
  replies: MrComment[];
}

const commentsKey = (workspaceId: string, mrId: string) =>
  ["collaboration", "mr-comments", workspaceId, mrId] as const;

export function useMrComments(workspaceId: string, mrId: string, enabled = true) {
  return useQuery({
    queryKey: commentsKey(workspaceId, mrId),
    queryFn: () =>
      api.getAll<MrCommentThread>(
        `/collaboration/workspaces/${workspaceId}/merge-requests/${mrId}/comments`,
        { query: { state: "all" }, maxItems: 300 },
      ),
    enabled,
  });
}

function useInvalidate(workspaceId: string, mrId: string) {
  const queryClient = useQueryClient();
  return useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: commentsKey(workspaceId, mrId) });
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "my-mentions"] });
  }, [queryClient, workspaceId, mrId]);
}

export function useCreateMrComment(workspaceId: string, mrId: string) {
  const invalidate = useInvalidate(workspaceId, mrId);
  return useMutation({
    mutationFn: (input: { body: string; blockKey?: string; parentId?: string }) =>
      api.post(`/collaboration/workspaces/${workspaceId}/merge-requests/${mrId}/comments`, input),
    onSuccess: invalidate,
  });
}

export function useEditMrComment(workspaceId: string, mrId: string) {
  const invalidate = useInvalidate(workspaceId, mrId);
  return useMutation({
    mutationFn: (input: { commentId: string; body: string }) =>
      api.patch(
        `/collaboration/workspaces/${workspaceId}/merge-requests/${mrId}/comments/${input.commentId}`,
        { body: input.body },
      ),
    onSuccess: invalidate,
  });
}

export function useDeleteMrComment(workspaceId: string, mrId: string) {
  const invalidate = useInvalidate(workspaceId, mrId);
  return useMutation({
    mutationFn: (commentId: string) =>
      api.del(
        `/collaboration/workspaces/${workspaceId}/merge-requests/${mrId}/comments/${commentId}`,
      ),
    onSuccess: invalidate,
  });
}

export function useResolveMrComment(workspaceId: string, mrId: string) {
  const invalidate = useInvalidate(workspaceId, mrId);
  return useMutation({
    mutationFn: (input: { commentId: string; resolved: boolean }) =>
      api.post(
        `/collaboration/workspaces/${workspaceId}/merge-requests/${mrId}/comments/${input.commentId}/resolve`,
        { resolved: input.resolved },
      ),
    onSuccess: invalidate,
  });
}

export function useToggleMrCommentReaction(workspaceId: string, mrId: string) {
  const invalidate = useInvalidate(workspaceId, mrId);
  return useMutation({
    mutationFn: (commentId: string) =>
      api.post<{ liked: boolean; likeCount: number }>(
        `/collaboration/workspaces/${workspaceId}/merge-requests/${mrId}/comments/${commentId}/reaction`,
        {},
      ),
    onSuccess: invalidate,
  });
}
