"use client";

import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type { UserRef } from "@/hooks/use-collaboration";

export interface RevenueRule {
  id: string;
  user: UserRef;
  shareBps: number;
  isActive: boolean;
  note: string | null;
  createdAt: string;
}

export interface RevenueRulesResponse {
  sellerId: string;
  seller: UserRef | null;
  currencyCode: string;
  canManage: boolean;
  totalBps: number;
  remainingBps: number;
  rules: RevenueRule[];
}

export interface RevenueDistribution {
  id: string;
  orderId: string;
  orderNumber: string;
  currencyCode: string;
  netCents: number;
  sharedCents: number;
  status: string;
  failureReason: string | null;
  distributedAt: string | null;
  createdAt: string;
  payouts: Array<{
    id: string;
    user: UserRef;
    shareBps: number;
    amountCents: number;
    status: string;
  }>;
}

export interface DistributeResult {
  scanned: number;
  distributed: number;
  pending: number;
  failed: number;
}

const rulesKey = (id: string) => ["collaboration", "revenue-rules", id] as const;
const distKey = (id: string) => ["collaboration", "revenue-distributions", id] as const;

export function useRevenueRules(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: rulesKey(workspaceId),
    queryFn: () =>
      api.get<RevenueRulesResponse>(`/collaboration/workspaces/${workspaceId}/revenue/rules`),
    enabled,
  });
}

export function useRevenueDistributions(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: distKey(workspaceId),
    queryFn: () =>
      api.getAll<RevenueDistribution>(
        `/collaboration/workspaces/${workspaceId}/revenue/distributions`,
        { maxItems: 100 },
      ),
    enabled,
  });
}

function useInvalidate(workspaceId: string) {
  const queryClient = useQueryClient();
  return useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: rulesKey(workspaceId) });
    void queryClient.invalidateQueries({ queryKey: distKey(workspaceId) });
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "workspace", workspaceId] });
  }, [queryClient, workspaceId]);
}

export function useUpsertRevenueRule(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (input: { userId: string; shareBps: number; isActive?: boolean; note?: string }) =>
      api.post(`/collaboration/workspaces/${workspaceId}/revenue/rules`, input),
    onSuccess: invalidate,
  });
}

export function useDeleteRevenueRule(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (ruleId: string) =>
      api.del(`/collaboration/workspaces/${workspaceId}/revenue/rules/${ruleId}`),
    onSuccess: invalidate,
  });
}

export function useDistributeRevenue(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: () =>
      api.post<DistributeResult>(`/collaboration/workspaces/${workspaceId}/revenue/distribute`, {
        limit: 25,
      }),
    onSuccess: invalidate,
  });
}
