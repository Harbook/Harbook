"use client";

import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type { ApplicationDecisionValue, ApplicationStatusValue } from "@/config/collaboration";
import type { UserRef } from "@/hooks/use-collaboration";

export interface ApplicationReviewRow {
  id: string;
  reviewer: UserRef;
  decision: string;
  note: string | null;
  proposalVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface ApplicationNoteRow {
  id: string;
  author: UserRef;
  body: string;
  createdAt: string;
}

export interface ApplicationReviewerRow {
  id: string;
  user: UserRef;
  assignedBy: UserRef;
  createdAt: string;
}

export interface EligibleReviewer extends UserRef {
  builtinRole: string;
}

export interface ApplicationDecisionStats {
  approvals: number;
  requiredApprovals: number;
  ownerApprovalRequired: boolean;
  ownerApproved: boolean;
  rejected: boolean;
  changesRequested: boolean;
  satisfied: boolean;
}

export interface ApplicationReviewDetail {
  id: string;
  status: ApplicationStatusValue;
  message: string;
  proposedContribution: string;
  experience: string | null;
  proposedChapterTitle: string | null;
  references: Array<{ label: string; url: string }>;
  applicant: UserRef & { bio: string | null; createdAt: string };
  applicantPortfolio: { articles: number; books: number };
  role: {
    id: string;
    title: string;
    grantedRole: string;
    chapterId: string | null;
    slots: number;
    filledCount: number;
    isOpen: boolean;
    chapter: { id: string; title: string } | null;
  } | null;
  opportunity: { id: string; title: string; maxContributors: number | null; status: string };
  capacity: {
    maxContributors: number | null;
    activeMembers: number;
    roleSlots: number | null;
    roleFilled: number | null;
  };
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
  latestVersion: number;
  reviews: ApplicationReviewRow[];
  pastReviews: ApplicationReviewRow[];
  notes: ApplicationNoteRow[];
  reviewers: ApplicationReviewerRow[];
  stats: ApplicationDecisionStats;
  submittedAt: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  resultingMemberId: string | null;
  chapterAssignmentId: string | null;
  viewer: {
    isApplicant: boolean;
    canReview: boolean;
    canAccept: boolean;
    canManageReviewers: boolean;
    canWriteNotes: boolean;
    isOwner: boolean;
  };
}

export interface AcceptanceResult {
  applicationId: string;
  status: ApplicationStatusValue;
  workspaceId: string;
  memberId: string;
  assignmentId: string | null;
  alreadyAccepted: boolean;
}

const detailKey = (workspaceId: string, applicationId: string) =>
  ["collaboration", "application-review", workspaceId, applicationId] as const;

export function useApplicationReviewDetail(workspaceId: string, applicationId: string) {
  return useQuery({
    queryKey: detailKey(workspaceId, applicationId),
    queryFn: () =>
      api
        .get<{ application: ApplicationReviewDetail }>(
          `/collaboration/workspaces/${workspaceId}/applications/${applicationId}`,
        )
        .then((data) => data.application),
    refetchOnMount: "always",
  });
}

export function useEligibleReviewers(workspaceId: string, applicationId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["collaboration", "application-reviewers", workspaceId, applicationId],
    queryFn: () =>
      api.get<{ reviewers: ApplicationReviewerRow[]; eligible: EligibleReviewer[] }>(
        `/collaboration/workspaces/${workspaceId}/applications/${applicationId}/reviewers`,
      ),
    enabled,
  });
}

function useInvalidate(workspaceId: string, applicationId: string) {
  const queryClient = useQueryClient();
  return useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: detailKey(workspaceId, applicationId) });
    void queryClient.invalidateQueries({
      queryKey: ["collaboration", "application-inbox", workspaceId],
    });
    void queryClient.invalidateQueries({
      queryKey: ["collaboration", "application-reviewers", workspaceId],
    });
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "workspace", workspaceId] });
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "applications"] });
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "application"] });
  }, [queryClient, workspaceId, applicationId]);
}

export function useSubmitApplicationReview(workspaceId: string, applicationId: string) {
  const invalidate = useInvalidate(workspaceId, applicationId);
  return useMutation({
    mutationFn: (input: { decision: ApplicationDecisionValue; note?: string; feedback?: string }) =>
      api.post(
        `/collaboration/workspaces/${workspaceId}/applications/${applicationId}/review`,
        input,
      ),
    onSuccess: invalidate,
  });
}

export function useAcceptApplication(workspaceId: string, applicationId: string) {
  const invalidate = useInvalidate(workspaceId, applicationId);
  return useMutation({
    mutationFn: () =>
      api.post<AcceptanceResult>(
        `/collaboration/workspaces/${workspaceId}/applications/${applicationId}/accept`,
        {},
      ),
    onSuccess: invalidate,
  });
}

export function useAddApplicationNote(workspaceId: string, applicationId: string) {
  const invalidate = useInvalidate(workspaceId, applicationId);
  return useMutation({
    mutationFn: (body: string) =>
      api.post(`/collaboration/workspaces/${workspaceId}/applications/${applicationId}/notes`, {
        body,
      }),
    onSuccess: invalidate,
  });
}

export function useDeleteApplicationNote(workspaceId: string, applicationId: string) {
  const invalidate = useInvalidate(workspaceId, applicationId);
  return useMutation({
    mutationFn: (noteId: string) =>
      api.del(
        `/collaboration/workspaces/${workspaceId}/applications/${applicationId}/notes/${noteId}`,
      ),
    onSuccess: invalidate,
  });
}

export function useAssignApplicationReviewer(workspaceId: string, applicationId: string) {
  const invalidate = useInvalidate(workspaceId, applicationId);
  return useMutation({
    mutationFn: (userId: string) =>
      api.post(`/collaboration/workspaces/${workspaceId}/applications/${applicationId}/reviewers`, {
        userId,
      }),
    onSuccess: invalidate,
  });
}

export function useUnassignApplicationReviewer(workspaceId: string, applicationId: string) {
  const invalidate = useInvalidate(workspaceId, applicationId);
  return useMutation({
    mutationFn: (userId: string) =>
      api.del(
        `/collaboration/workspaces/${workspaceId}/applications/${applicationId}/reviewers/${userId}`,
      ),
    onSuccess: invalidate,
  });
}
