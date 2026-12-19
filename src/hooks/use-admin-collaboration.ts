"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type { UserRef } from "@/hooks/use-collaboration";
import type { RevenueDistribution } from "@/hooks/use-collaboration-revenue";

export interface AdminCollaborationStats {
  workspaces: number;
  archivedWorkspaces: number;
  activeMembers: number;
  openMergeRequests: number;
  mergedMergeRequests: number;
  unresolvedConflicts: number;
  pendingWithdrawals: number;
  pendingInvitations: number;
  pendingJoinRequests: number;
  activeBranches: number;
  failedDistributions: number;
  revenue: Array<{ currencyCode: string; sharedCents: number; distributions: number }>;
}

export interface AdminWorkspaceRow {
  id: string;
  targetType: "BOOK" | "ARTICLE";
  owner: UserRef;
  content: {
    id: string;
    title: string;
    slug: string;
    status: string;
    coverImageUrl: string | null;
  } | null;
  memberCount: number;
  mergeRequestCount: number;
  withdrawalCount: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminWorkspaceDetail {
  workspace: AdminWorkspaceRow;
  publicationApprovedAt: string | null;
  members: Array<{
    id: string;
    user: UserRef;
    builtinRole: string;
    customRole: { name: string } | null;
    joinedAt: string;
  }>;
  mergeRequests: Array<{
    id: string;
    number: number;
    title: string;
    status: string;
    requiredApprovals: number;
    approvals: number;
    conflicts: number;
    author: UserRef;
    createdAt: string;
    mergedAt: string | null;
  }>;
  withdrawals: Array<{
    id: string;
    type: string;
    status: string;
    targetSummary: string | null;
    requester: UserRef;
    createdAt: string;
  }>;
  revenueRules: Array<{ id: string; user: UserRef; shareBps: number; isActive: boolean }>;
  activity: Array<{ id: string; type: string; actor: UserRef | null; createdAt: string }>;
}

export interface AdminWithdrawalRow {
  id: string;
  workspaceId: string;
  projectTitle: string | null;
  type: string;
  status: string;
  reason: string;
  targetSummary: string | null;
  mergedAtRequest: boolean;
  requester: UserRef;
  chapter: { id: string; title: string; status: string } | null;
  createdAt: string;
  completedAt: string | null;
}

export function useAdminCollaborationStats() {
  return useQuery({
    queryKey: ["admin", "collaboration", "stats"],
    queryFn: () =>
      api
        .get<{ stats: AdminCollaborationStats }>("/admin/collaboration/stats")
        .then((d) => d.stats),
    refetchInterval: 60_000,
  });
}

export function useAdminWorkspaces(query: { page: number; q?: string; archived?: boolean }) {
  return useQuery({
    queryKey: ["admin", "collaboration", "workspaces", query],
    queryFn: () =>
      api.getPage<AdminWorkspaceRow>("/admin/collaboration/workspaces", {
        query: {
          page: query.page,
          pageSize: 15,
          q: query.q || undefined,
          archived: query.archived || undefined,
        },
      }),
  });
}

export function useAdminWorkspaceDetail(id: string | null) {
  return useQuery({
    queryKey: ["admin", "collaboration", "workspace", id],
    queryFn: () => api.get<AdminWorkspaceDetail>(`/admin/collaboration/workspaces/${id}`),
    enabled: Boolean(id),
  });
}

export function useAdminWithdrawals(page: number) {
  return useQuery({
    queryKey: ["admin", "collaboration", "withdrawals", page],
    queryFn: () =>
      api.getPage<AdminWithdrawalRow>("/admin/collaboration/withdrawals", {
        query: { page, pageSize: 15 },
      }),
  });
}

export function useAdminRevenueDistributions(page: number) {
  return useQuery({
    queryKey: ["admin", "collaboration", "revenue", page],
    queryFn: () =>
      api.getPage<RevenueDistribution>("/admin/collaboration/revenue", {
        query: { page, pageSize: 15 },
      }),
  });
}
