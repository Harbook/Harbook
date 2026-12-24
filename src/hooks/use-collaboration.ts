"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type {
  AssignableRole,
  BuiltinRole,
  Capability,
  WorkspaceSettings,
} from "@/config/collaboration";

export interface UserRef {
  id: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
}
export interface ContentRef {
  id: string;
  title: string;
  slug: string;
  coverImageUrl: string | null;
  status: string;
}

export interface WorkspaceSummary {
  id: string;
  targetType: "BOOK" | "ARTICLE";
  isOwner: boolean;
  myRole: string | null;
  memberCount: number;
  content: ContentRef | null;
  updatedAt: string;
  createdAt: string;
}

export interface MyInvitation {
  id: string;
  role: BuiltinRole;
  message: string | null;
  inviter: UserRef;
  workspace: {
    id: string;
    targetType: "BOOK" | "ARTICLE";
    content: { id: string; title: string; coverImageUrl: string | null } | null;
  };
  expiresAt: string;
  createdAt: string;
}

export interface MemberRow {
  id: string;
  user: UserRef;
  builtinRole: BuiltinRole;
  customRole: { id: string; name: string } | null;
  joinedAt: string;
}

export interface CustomRoleRow {
  id: string;
  name: string;
  permissions: string[];
}

export interface ActivityItem {
  id: string;
  type: string;
  actor: UserRef | null;
  entityType: string | null;
  entityId: string | null;
  payload: unknown;
  createdAt: string;
}

export interface WorkspaceInvitationRow {
  id: string;
  role: BuiltinRole;
  email: string | null;
  message: string | null;
  inviter: UserRef;
  invitee: UserRef | null;
  expiresAt: string;
  createdAt: string;
}

export interface JoinRequestRow {
  id: string;
  user: UserRef;
  message: string | null;
  createdAt: string;
}

export interface MemberOverview {
  visibility: "member";
  workspace: {
    id: string;
    targetType: "BOOK" | "ARTICLE";
    ownerId: string;
    createdAt: string;
    updatedAt: string;
  };
  content: (ContentRef & { description: string | null }) | null;
  owner: UserRef;
  settings: WorkspaceSettings;
  isOwner: boolean;
  capabilities: Capability[];
  customRoles: CustomRoleRow[];
  members: MemberRow[];
  counts: {
    members: number;
    pendingInvitations: number;
    pendingJoinRequests: number;
    chapters: number;
    publishedChapters: number;
  };
  recentActivity: ActivityItem[];
}

export interface PublicOverview {
  visibility: "public";
  workspace: { id: string; targetType: "BOOK" | "ARTICLE" };
  content: { title: string; coverImageUrl: string | null } | null;
  memberCount: number;
  hasPendingRequest: boolean;
}

export type WorkspaceOverview = MemberOverview | PublicOverview;

const LIST_KEY = ["collaboration", "workspaces"] as const;
const INVITES_KEY = ["collaboration", "invitations"] as const;
const wsKey = (id: string) => ["collaboration", "workspace", id] as const;

export function useMyWorkspaces() {
  return useQuery({
    queryKey: LIST_KEY,
    queryFn: () =>
      api
        .get<{ workspaces: WorkspaceSummary[] }>("/collaboration/workspaces")
        .then((d) => d.workspaces),
  });
}

export function useMyInvitations() {
  return useQuery({
    queryKey: INVITES_KEY,
    queryFn: () =>
      api
        .get<{ invitations: MyInvitation[] }>("/collaboration/invitations")
        .then((d) => d.invitations),
  });
}

export function useWorkspace(id: string | null) {
  return useQuery({
    queryKey: wsKey(id ?? ""),
    queryFn: () => api.get<WorkspaceOverview>(`/collaboration/workspaces/${id}`),
    enabled: Boolean(id),
    refetchOnMount: "always",
  });
}

export function useWorkspaceInvitations(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ["collaboration", "workspace-invitations", id],
    queryFn: () =>
      api
        .get<{ invitations: WorkspaceInvitationRow[] }>(
          `/collaboration/workspaces/${id}/invitations`,
        )
        .then((d) => d.invitations),
    enabled,
  });
}

export function useJoinRequests(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ["collaboration", "join-requests", id],
    queryFn: () =>
      api
        .get<{ requests: JoinRequestRow[] }>(`/collaboration/workspaces/${id}/requests`)
        .then((d) => d.requests),
    enabled,
  });
}

export function useWorkspaceActivity(id: string, page: number, enabled: boolean) {
  return useQuery({
    queryKey: ["collaboration", "activity", id, page],
    queryFn: () =>
      api.getPage<ActivityItem>(`/collaboration/workspaces/${id}/activity`, {
        query: { page, pageSize: 20 },
      }),
    enabled,
  });
}

/** One invalidate helper keeps every collaboration surface in sync. */
function useInvalidateWorkspace(id: string) {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: wsKey(id) });
    void queryClient.invalidateQueries({ queryKey: ["collaboration"] });
  };
}

export function useCreateWorkspace() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { bookId?: string; articleId?: string }) =>
      api
        .post<{ workspace: { id: string } }>("/collaboration/workspaces", input)
        .then((d) => d.workspace),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: LIST_KEY }),
  });
}

export function useRespondInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { token?: string; invitationId?: string; accept: boolean }) =>
      api.post<{ status: "ACCEPTED" | "DECLINED"; workspaceId: string }>(
        "/collaboration/invitations/respond",
        input,
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: INVITES_KEY });
      void queryClient.invalidateQueries({ queryKey: LIST_KEY });
    },
  });
}

export function useInviteMember(id: string) {
  const invalidate = useInvalidateWorkspace(id);
  return useMutation({
    mutationFn: (input: {
      username?: string;
      email?: string;
      role: AssignableRole;
      message?: string;
    }) =>
      api.post<{ invitation: { id: string }; token: string; invitePath: string }>(
        `/collaboration/workspaces/${id}/invitations`,
        input,
      ),
    onSuccess: invalidate,
  });
}

export function useRevokeInvitation(id: string) {
  const invalidate = useInvalidateWorkspace(id);
  return useMutation({
    mutationFn: (invitationId: string) =>
      api.del(`/collaboration/workspaces/${id}/invitations/${invitationId}`),
    onSuccess: invalidate,
  });
}

export function useChangeMemberRole(id: string) {
  const invalidate = useInvalidateWorkspace(id);
  return useMutation({
    mutationFn: (input: { memberId: string; role?: AssignableRole; customRoleId?: string }) =>
      api.patch(`/collaboration/workspaces/${id}/members/${input.memberId}`, {
        ...(input.role ? { role: input.role } : {}),
        ...(input.customRoleId ? { customRoleId: input.customRoleId } : {}),
      }),
    onSuccess: invalidate,
  });
}

export function useRemoveMember(id: string) {
  const invalidate = useInvalidateWorkspace(id);
  return useMutation({
    mutationFn: (memberId: string) =>
      api.del(`/collaboration/workspaces/${id}/members/${memberId}`),
    onSuccess: invalidate,
  });
}

export function useReviewJoinRequest(id: string) {
  const invalidate = useInvalidateWorkspace(id);
  return useMutation({
    mutationFn: (input: {
      requestId: string;
      action: "APPROVE" | "REJECT";
      role: AssignableRole;
    }) =>
      api.post(`/collaboration/workspaces/${id}/requests/${input.requestId}`, {
        action: input.action,
        role: input.role,
      }),
    onSuccess: invalidate,
  });
}

export function useRequestToJoin(id: string) {
  const invalidate = useInvalidateWorkspace(id);
  return useMutation({
    mutationFn: (message?: string) =>
      api.post(`/collaboration/workspaces/${id}/requests`, { message }),
    onSuccess: invalidate,
  });
}

export function useUpdateSettings(id: string) {
  const invalidate = useInvalidateWorkspace(id);
  return useMutation({
    mutationFn: (settings: WorkspaceSettings) =>
      api
        .patch<{ settings: WorkspaceSettings }>(`/collaboration/workspaces/${id}`, { settings })
        .then((d) => d.settings),
    onSuccess: invalidate,
  });
}

export function useCreateCustomRole(id: string) {
  const invalidate = useInvalidateWorkspace(id);
  return useMutation({
    mutationFn: (input: { name: string; permissions: string[] }) =>
      api.post(`/collaboration/workspaces/${id}/roles`, input),
    onSuccess: invalidate,
  });
}

export function useDeleteCustomRole(id: string) {
  const invalidate = useInvalidateWorkspace(id);
  return useMutation({
    mutationFn: (roleId: string) => api.del(`/collaboration/workspaces/${id}/roles/${roleId}`),
    onSuccess: invalidate,
  });
}

export function useTransferOwnership(id: string) {
  const invalidate = useInvalidateWorkspace(id);
  return useMutation({
    mutationFn: (userId: string) =>
      api.post(`/collaboration/workspaces/${id}/transfer`, { userId }),
    onSuccess: invalidate,
  });
}

export function useLeaveWorkspace(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post(`/collaboration/workspaces/${id}/leave`, {}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["collaboration"] }),
  });
}
