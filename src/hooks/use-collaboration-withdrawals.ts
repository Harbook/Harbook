"use client";

import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type { WithdrawalStatusValue, WithdrawalTypeValue } from "@/config/collaboration";
import type { UserRef } from "@/hooks/use-collaboration";

export interface WithdrawalRow {
  id: string;
  type: WithdrawalTypeValue;
  status: WithdrawalStatusValue;
  reason: string;
  targetSummary: string | null;
  mergedAtRequest: boolean;
  reviewNote: string | null;
  resolutionSummary: string | null;
  requester: UserRef;
  reviewedBy: UserRef | null;
  chapter: { id: string; title: string; status: string; orderIndex: number } | null;
  contribution: {
    id: string;
    kind: string;
    wordCount: number;
    voided: boolean;
    merged: boolean;
    user: UserRef;
  } | null;
  reviewedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  workspaceId?: string;
  projectTitle?: string | null;
}

export interface WithdrawalDetail {
  request: WithdrawalRow;
  reviews: Array<{
    id: string;
    decision: string;
    note: string | null;
    reviewer: UserRef;
    createdAt: string;
  }>;
  execution: { effects: string[]; blockingReason: string | null; canComplete: boolean };
  viewer: { isRequester: boolean; canReview: boolean; canCancel: boolean; canComplete: boolean };
}

const listKey = (id: string) => ["collaboration", "withdrawals", id] as const;
const detailKey = (id: string, requestId: string) =>
  ["collaboration", "withdrawal", id, requestId] as const;

export function useWithdrawals(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: listKey(workspaceId),
    queryFn: () =>
      api.getAll<WithdrawalRow>(`/collaboration/workspaces/${workspaceId}/withdrawals`, {
        maxItems: 200,
      }),
    enabled,
  });
}

export function useWithdrawal(workspaceId: string, requestId: string | null) {
  return useQuery({
    queryKey: detailKey(workspaceId, requestId ?? ""),
    queryFn: () =>
      api.get<WithdrawalDetail>(
        `/collaboration/workspaces/${workspaceId}/withdrawals/${requestId}`,
      ),
    enabled: Boolean(requestId),
    refetchOnMount: "always",
  });
}

export function useMyWithdrawals() {
  return useQuery({
    queryKey: ["collaboration", "my-withdrawals"],
    queryFn: () =>
      api.getPage<WithdrawalRow>("/collaboration/withdrawals", { query: { pageSize: 5 } }),
  });
}

function useInvalidate(workspaceId: string) {
  const queryClient = useQueryClient();
  return useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: listKey(workspaceId) });
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "withdrawal", workspaceId] });
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "my-withdrawals"] });
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "workspace", workspaceId] });
    void queryClient.invalidateQueries({
      queryKey: ["collaboration", "contributions", workspaceId],
    });
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "credits", workspaceId] });
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "chapters", workspaceId] });
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "readiness", workspaceId] });
  }, [queryClient, workspaceId]);
}

export function useCreateWithdrawal(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (input: {
      type: WithdrawalTypeValue;
      chapterId?: string;
      contributionId?: string;
      reason: string;
    }) => api.post(`/collaboration/workspaces/${workspaceId}/withdrawals`, input),
    onSuccess: invalidate,
  });
}

export function useReviewWithdrawal(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (input: {
      requestId: string;
      action: "START_REVIEW" | "REQUEST_INFO" | "APPROVE" | "REJECT";
      note?: string;
    }) =>
      api.post(`/collaboration/workspaces/${workspaceId}/withdrawals/${input.requestId}/review`, {
        action: input.action,
        note: input.note,
      }),
    onSuccess: invalidate,
  });
}

export function useCancelWithdrawal(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (input: { requestId: string; note?: string }) =>
      api.post(`/collaboration/workspaces/${workspaceId}/withdrawals/${input.requestId}/cancel`, {
        note: input.note,
      }),
    onSuccess: invalidate,
  });
}

export function useCompleteWithdrawal(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (requestId: string) =>
      api.post<{ effects: string[] }>(
        `/collaboration/workspaces/${workspaceId}/withdrawals/${requestId}/complete`,
        {},
      ),
    onSuccess: invalidate,
  });
}
