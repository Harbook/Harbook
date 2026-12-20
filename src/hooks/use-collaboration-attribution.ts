"use client";

import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type { ContributionKindValue, CreditKindValue } from "@/config/collaboration";
import type { UserRef } from "@/hooks/use-collaboration";

export interface ContributionRow {
  id: string;
  user: UserRef;
  kind: string;
  chapter: { id: string; title: string } | null;
  mergeRequest: { id: string; number: number } | null;
  wordCount: number;
  note: string | null;
  isAuto: boolean;
  recordedBy: UserRef | null;
  voidedAt: string | null;
  voidReason: string | null;
  createdAt: string;
}

export interface ContributionSummary {
  contributors: Array<{
    userId: string;
    user: UserRef | null;
    total: number;
    words: number;
    kinds: Record<string, number>;
  }>;
}

export interface CreditRow {
  id: string;
  user: UserRef | null;
  displayName: string | null;
  kind: string;
  chapter: { id: string; title: string } | null;
  orderIndex: number;
  note: string | null;
  isPublic: boolean;
  createdAt: string;
}

export interface PublicCredit {
  id: string;
  kind: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  chapterTitle: string | null;
  note: string | null;
}

export interface ReadinessCheck {
  key: string;
  status: "pass" | "fail" | "warn";
  blocking: boolean;
  count: number;
}

export interface ReadinessReport {
  contentTitle: string | null;
  chapterCount: number;
  ready: boolean;
  approvalRequired: boolean;
  approvedAt: string | null;
  approvedBy: UserRef | null;
  approvalStale: boolean;
  isOwner: boolean;
  checks: ReadinessCheck[];
}

const contributionsKey = (id: string) => ["collaboration", "contributions", id] as const;
const summaryKey = (id: string) => ["collaboration", "contribution-summary", id] as const;
const creditsKey = (id: string) => ["collaboration", "credits", id] as const;
const readinessKey = (id: string) => ["collaboration", "readiness", id] as const;

export function useContributions(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: contributionsKey(workspaceId),
    queryFn: () =>
      api.getAll<ContributionRow>(`/collaboration/workspaces/${workspaceId}/contributions`, {
        maxItems: 300,
      }),
    enabled,
  });
}

export function useContributionSummary(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: summaryKey(workspaceId),
    queryFn: () =>
      api.get<ContributionSummary>(
        `/collaboration/workspaces/${workspaceId}/contributions/summary`,
      ),
    enabled,
  });
}

export function useCredits(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: creditsKey(workspaceId),
    queryFn: () =>
      api.get<{ credits: CreditRow[]; canManage: boolean }>(
        `/collaboration/workspaces/${workspaceId}/credits`,
      ),
    enabled,
  });
}

export function usePublicCredits(targetType: "BOOK" | "ARTICLE", targetId: string | null) {
  return useQuery({
    queryKey: ["collaboration", "public-credits", targetType, targetId],
    queryFn: () =>
      api
        .get<{ credits: PublicCredit[] }>("/collaboration/credits", {
          query: { targetType, targetId: targetId! },
        })
        .then((data) => data.credits),
    enabled: Boolean(targetId),
    staleTime: 60_000,
  });
}

export function useReadiness(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: readinessKey(workspaceId),
    queryFn: () => api.get<ReadinessReport>(`/collaboration/workspaces/${workspaceId}/readiness`),
    enabled,
    refetchOnMount: "always",
  });
}

function useInvalidate(workspaceId: string) {
  const queryClient = useQueryClient();
  return useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: contributionsKey(workspaceId) });
    void queryClient.invalidateQueries({ queryKey: summaryKey(workspaceId) });
    void queryClient.invalidateQueries({ queryKey: creditsKey(workspaceId) });
    void queryClient.invalidateQueries({ queryKey: readinessKey(workspaceId) });
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "workspace", workspaceId] });
  }, [queryClient, workspaceId]);
}

export function useRecordContribution(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (input: {
      userId: string;
      kind: ContributionKindValue;
      chapterId?: string | null;
      wordCount?: number;
      note?: string;
    }) => api.post(`/collaboration/workspaces/${workspaceId}/contributions`, input),
    onSuccess: invalidate,
  });
}

export function useVoidContribution(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (input: { recordId: string; reason: string }) =>
      api.del(`/collaboration/workspaces/${workspaceId}/contributions/${input.recordId}`, {
        body: { reason: input.reason },
      }),
    onSuccess: invalidate,
  });
}

export function useCreateCredit(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (input: {
      userId?: string;
      displayName?: string;
      kind: CreditKindValue;
      chapterId?: string | null;
      orderIndex?: number;
      note?: string;
      isPublic?: boolean;
    }) => api.post(`/collaboration/workspaces/${workspaceId}/credits`, input),
    onSuccess: invalidate,
  });
}

export function useUpdateCredit(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (input: {
      creditId: string;
      isPublic?: boolean;
      orderIndex?: number;
      kind?: CreditKindValue;
    }) =>
      api.patch(`/collaboration/workspaces/${workspaceId}/credits/${input.creditId}`, {
        ...(input.isPublic !== undefined ? { isPublic: input.isPublic } : {}),
        ...(input.orderIndex !== undefined ? { orderIndex: input.orderIndex } : {}),
        ...(input.kind ? { kind: input.kind } : {}),
      }),
    onSuccess: invalidate,
  });
}

export function useDeleteCredit(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (creditId: string) =>
      api.del(`/collaboration/workspaces/${workspaceId}/credits/${creditId}`),
    onSuccess: invalidate,
  });
}

export function useSuggestCredits(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: () =>
      api.post<{ created: number }>(`/collaboration/workspaces/${workspaceId}/credits/suggest`, {}),
    onSuccess: invalidate,
  });
}

export function useApprovePublication(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: () => api.post(`/collaboration/workspaces/${workspaceId}/readiness/approval`, {}),
    onSuccess: invalidate,
  });
}

export function useRevokeApproval(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: () => api.del(`/collaboration/workspaces/${workspaceId}/readiness/approval`),
    onSuccess: invalidate,
  });
}
