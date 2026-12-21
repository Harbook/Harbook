"use client";

import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type {
  AssignableRole,
  OpportunityStatusValue,
  OpportunityInteractionValue,
} from "@/config/collaboration";
import type { UserRef } from "@/hooks/use-collaboration";

export interface OpportunityRoleView {
  id: string;
  title: string;
  grantedRole: string;
  chapter: { id: string; title: string; orderIndex: number } | null;
  skills: string[];
  slotsLeft: number;
  description?: string | null;
  expectedContribution?: string | null;
  slots?: number;
}

export interface OpportunityCardData {
  id: string;
  workspaceId: string;
  title: string;
  summary: string;
  skills: string[];
  deadline: string | null;
  publishedAt: string | null;
  targetType: "BOOK" | "ARTICLE";
  project: { id: string; title: string; slug: string; coverImageUrl: string | null } | null;
  category: { id: string; slug: string; name: string } | null;
  owner: UserRef;
  contributors: UserRef[];
  memberCount: number;
  openSlots: number;
  roles: OpportunityRoleView[];
  score: number;
}

export interface OpportunityDetail extends OpportunityCardData {
  description: string | null;
  instructions: string | null;
  status: OpportunityStatusValue;
  acceptingApplications: boolean;
  maxContributors: number | null;
  viewer: { isOwner: boolean; isMember: boolean; hasPendingRequest: boolean; canRequest: boolean };
}

export interface ManagedRole {
  id: string;
  title: string;
  description: string | null;
  grantedRole: string;
  customRole: { id: string; name: string } | null;
  chapter: { id: string; title: string; orderIndex: number } | null;
  expectedContribution: string | null;
  skills: string[];
  slots: number;
  filledCount: number;
  isOpen: boolean;
  sortOrder: number;
}

export interface ManagedOpportunity {
  id: string;
  title: string;
  summary: string;
  description: string | null;
  status: OpportunityStatusValue;
  isPublic: boolean;
  acceptingApplications: boolean;
  deadline: string | null;
  maxContributors: number | null;
  skills: string[];
  instructions: string | null;
  publishedAt: string | null;
  updatedAt: string;
  roles: ManagedRole[];
}

const feedKey = ["collaboration", "opportunities", "feed"] as const;
const manageKey = (id: string) => ["collaboration", "opportunity", id] as const;

export function useFeedOpportunities(enabled = true) {
  return useQuery({
    queryKey: feedKey,
    queryFn: () =>
      api.getPage<OpportunityCardData>("/collaboration/opportunities", {
        query: { context: "feed", pageSize: 6 },
      }),
    enabled,
    staleTime: 60_000,
  });
}

export function useBrowseOpportunities(page: number, q?: string) {
  return useQuery({
    queryKey: ["collaboration", "opportunities", "browse", page, q],
    queryFn: () =>
      api.getPage<OpportunityCardData>("/collaboration/opportunities", {
        query: { context: "browse", page, pageSize: 12, q: q || undefined },
      }),
  });
}

export function useOpportunityDetail(id: string | null) {
  return useQuery({
    queryKey: ["collaboration", "opportunity-detail", id],
    queryFn: () => api.get<OpportunityDetail>(`/collaboration/opportunities/${id}`),
    enabled: Boolean(id),
  });
}

export function useWorkspaceOpportunity(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: manageKey(workspaceId),
    queryFn: () =>
      api.get<{ opportunity: ManagedOpportunity | null; canManage: boolean; memberCount: number }>(
        `/collaboration/workspaces/${workspaceId}/opportunity`,
      ),
    enabled,
  });
}

function useInvalidate(workspaceId?: string) {
  const queryClient = useQueryClient();
  return useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "opportunities"] });
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "opportunity-detail"] });
    if (workspaceId) void queryClient.invalidateQueries({ queryKey: manageKey(workspaceId) });
  }, [queryClient, workspaceId]);
}

export function useOpportunityInteraction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; kind: OpportunityInteractionValue }) =>
      api.post(`/collaboration/opportunities/${input.id}/interactions`, { kind: input.kind }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["collaboration", "opportunities"] }),
  });
}

export function useUpsertOpportunity(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (input: {
      title: string;
      summary: string;
      description?: string | null;
      isPublic: boolean;
      acceptingApplications: boolean;
      deadline?: string | null;
      maxContributors?: number | null;
      skills: string[];
      instructions?: string | null;
    }) => api.put(`/collaboration/workspaces/${workspaceId}/opportunity`, input),
    onSuccess: invalidate,
  });
}

export function useOpportunityStatus(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (status: OpportunityStatusValue) =>
      api.patch(`/collaboration/workspaces/${workspaceId}/opportunity`, { status }),
    onSuccess: invalidate,
  });
}

export function useCreateOpportunityRole(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (input: {
      title: string;
      description?: string | null;
      grantedRole: AssignableRole;
      chapterId?: string | null;
      expectedContribution?: string | null;
      skills: string[];
      slots: number;
    }) => api.post(`/collaboration/workspaces/${workspaceId}/opportunity/roles`, input),
    onSuccess: invalidate,
  });
}

export function useUpdateOpportunityRole(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (input: { roleId: string; isOpen?: boolean; slots?: number }) =>
      api.patch(`/collaboration/workspaces/${workspaceId}/opportunity/roles/${input.roleId}`, {
        ...(input.isOpen !== undefined ? { isOpen: input.isOpen } : {}),
        ...(input.slots !== undefined ? { slots: input.slots } : {}),
      }),
    onSuccess: invalidate,
  });
}

export function useDeleteOpportunityRole(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (roleId: string) =>
      api.del(`/collaboration/workspaces/${workspaceId}/opportunity/roles/${roleId}`),
    onSuccess: invalidate,
  });
}
