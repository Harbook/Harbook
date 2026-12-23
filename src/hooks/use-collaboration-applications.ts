"use client";

import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type { ApplicationStatusValue } from "@/config/collaboration";
import type { UserRef } from "@/hooks/use-collaboration";

export interface ApplicationReference {
  label: string;
  url: string;
}

export interface ProposalMeta {
  id: string;
  version: number;
  title: string;
  wordCount: number;
  outline: string | null;
  note: string | null;
  createdAt: string;
}

export interface ApplicationRow {
  id: string;
  status: ApplicationStatusValue;
  message: string;
  proposedContribution: string;
  experience: string | null;
  proposedChapterTitle: string | null;
  references: ApplicationReference[];
  role: { id: string; title: string; grantedRole: string; chapterId?: string | null } | null;
  applicant?: UserRef;
  opportunity: {
    id: string;
    title: string;
    summary?: string;
    status?: string;
    deadline?: string | null;
    acceptingApplications?: boolean;
  };
  workspace: {
    id: string;
    targetType: "BOOK" | "ARTICLE";
    ownerId?: string;
    owner?: UserRef;
    project: { id: string; title: string; slug: string; coverImageUrl: string | null } | null;
  };
  proposals: ProposalMeta[];
  attachments: Array<{
    id: string;
    assetId?: string;
    label: string | null;
    url: string;
    mimeType: string;
    sizeBytes: number;
  }>;
  counts: { proposals: number; attachments: number };
  submittedAt: string | null;
  lastActivityAt: string;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface ApplicationDetail extends ApplicationRow {
  latestProposal: {
    id: string;
    version: number;
    title: string;
    content: unknown;
    contentText: string;
    outline: string | null;
  } | null;
  timeline: Array<{ id: string; type: string; payload: unknown; createdAt: string }>;
  canEdit: boolean;
  canSubmit: boolean;
  canWithdraw: boolean;
  canResubmit: boolean;
}

export interface InboxRow {
  id: string;
  status: ApplicationStatusValue;
  applicant: UserRef;
  role: { id: string; title: string; grantedRole: string } | null;
  opportunity: { id: string; title: string };
  message: string;
  proposedContribution: string;
  proposedChapterTitle: string | null;
  latestProposal: {
    id: string;
    version: number;
    title: string;
    wordCount: number;
    createdAt: string;
  } | null;
  counts: { proposals: number; attachments: number };
  submittedAt: string | null;
  lastActivityAt: string;
  createdAt: string;
}

export interface InboxDetail {
  id: string;
  status: ApplicationStatusValue;
  message: string;
  proposedContribution: string;
  experience: string | null;
  proposedChapterTitle: string | null;
  references: ApplicationReference[];
  applicant: UserRef & { bio: string | null; createdAt: string };
  applicantPortfolio: { articles: number; books: number };
  role: { id: string; title: string; grantedRole: string; chapterId: string | null } | null;
  opportunity: { id: string; title: string };
  proposals: Array<{
    id: string;
    version: number;
    title: string;
    content: unknown;
    contentText: string;
    wordCount: number;
    outline: string | null;
    note: string | null;
    createdAt: string;
  }>;
  attachments: Array<{
    id: string;
    label: string | null;
    url: string;
    mimeType: string;
    sizeBytes: number;
  }>;
  timeline: Array<{
    id: string;
    type: string;
    actor: UserRef | null;
    payload: unknown;
    createdAt: string;
  }>;
  submittedAt: string | null;
  decisionNote: string | null;
  canDecide: boolean;
}

const myListKey = ["collaboration", "applications", "mine"] as const;
const myKey = (id: string) => ["collaboration", "application", id] as const;
const inboxKey = (id: string) => ["collaboration", "application-inbox", id] as const;

export function useMyApplications(status?: ApplicationStatusValue) {
  return useQuery({
    queryKey: [...myListKey, status ?? "all"],
    queryFn: () =>
      api.getPage<ApplicationRow>("/collaboration/applications", {
        query: { pageSize: 50, status },
      }),
  });
}

export function useMyApplication(id: string | null) {
  return useQuery({
    queryKey: myKey(id ?? ""),
    queryFn: () =>
      api
        .get<{ application: ApplicationDetail }>(`/collaboration/applications/${id}`)
        .then((d) => d.application),
    enabled: Boolean(id),
    refetchOnMount: "always",
  });
}

export function useApplicationInbox(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: inboxKey(workspaceId),
    queryFn: () =>
      api.get<{
        applications: InboxRow[];
        counts: Record<string, number>;
      }>(`/collaboration/workspaces/${workspaceId}/applications`, { query: { pageSize: 50 } }),
    enabled,
  });
}

export function useInboxApplication(workspaceId: string, applicationId: string | null) {
  return useQuery({
    queryKey: [...inboxKey(workspaceId), applicationId],
    queryFn: () =>
      api
        .get<{ application: InboxDetail }>(
          `/collaboration/workspaces/${workspaceId}/applications/${applicationId}`,
        )
        .then((d) => d.application),
    enabled: Boolean(applicationId),
  });
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "applications"] });
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "application"] });
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "application-inbox"] });
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "opportunity-detail"] });
  }, [queryClient]);
}

export interface CreateApplicationInput {
  opportunityId: string;
  roleId?: string | null;
  message: string;
  proposedContribution: string;
  experience?: string | null;
  proposedChapterTitle?: string | null;
  references: ApplicationReference[];
  proposal?: { title: string; content: unknown; outline?: string | null };
  submit: boolean;
}

export function useCreateApplication() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: CreateApplicationInput) =>
      api
        .post<{ application: ApplicationRow }>("/collaboration/applications", input)
        .then((d) => d.application),
    onSuccess: invalidate,
  });
}

export function useUpdateApplication(id: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (
      input: Partial<Omit<CreateApplicationInput, "opportunityId" | "proposal" | "submit">>,
    ) => api.patch(`/collaboration/applications/${id}`, input),
    onSuccess: invalidate,
  });
}

export function useSubmitApplication(id: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: () => api.post(`/collaboration/applications/${id}/submit`, {}),
    onSuccess: invalidate,
  });
}

export function useAddProposal(id: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: {
      title: string;
      content: unknown;
      outline?: string | null;
      note?: string;
    }) =>
      api.post<{ proposal: { version: number; resubmitted: boolean } }>(
        `/collaboration/applications/${id}/proposals`,
        input,
      ),
    onSuccess: invalidate,
  });
}

export function useWithdrawApplication(id: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: () => api.del(`/collaboration/applications/${id}`),
    onSuccess: invalidate,
  });
}

export function useAttachAsset(id: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { assetId: string; label?: string }) =>
      api.post(`/collaboration/applications/${id}/attachments`, input),
    onSuccess: invalidate,
  });
}

export function useDetachAsset(id: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (attachmentId: string) =>
      api.del(`/collaboration/applications/${id}/attachments/${attachmentId}`),
    onSuccess: invalidate,
  });
}
