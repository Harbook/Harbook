"use client";

import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type {
  AssignableRole,
  CollaborationFeedFrequencyValue,
  CollaborationProjectTypeValue,
} from "@/config/collaboration";

export interface CollaborationPreferences {
  isEnabled: boolean;
  preferredRoles: string[];
  preferredCategoryIds: string[];
  skills: string[];
  projectTypes: string[];
  feedFrequency: CollaborationFeedFrequencyValue;
  allowInvitations: boolean;
  showInSuggestions: boolean;
  notifyOnMatch: boolean;
}

export interface CollaborationPreferencePatch {
  isEnabled?: boolean;
  preferredRoles?: AssignableRole[];
  preferredCategoryIds?: string[];
  skills?: string[];
  projectTypes?: CollaborationProjectTypeValue[];
  feedFrequency?: CollaborationFeedFrequencyValue;
  allowInvitations?: boolean;
  showInSuggestions?: boolean;
  notifyOnMatch?: boolean;
}

export interface SuggestedContributor {
  id: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
  bio: string | null;
  skills: string[];
  preferredRoles: string[];
  matchReasons: Array<"ROLE" | "SKILL" | "CATEGORY">;
  portfolio: { articles: number; books: number };
  memberSince: string;
}

const PREF_KEY = ["collaboration", "preferences"] as const;

export function useCollaborationPreferences(enabled = true) {
  return useQuery({
    queryKey: PREF_KEY,
    queryFn: () =>
      api
        .get<{ preferences: CollaborationPreferences }>("/collaboration/preferences")
        .then((data) => data.preferences),
    enabled,
    staleTime: 60_000,
  });
}

export function useUpdateCollaborationPreferences() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CollaborationPreferencePatch) =>
      api
        .patch<{ preferences: CollaborationPreferences }>("/collaboration/preferences", input)
        .then((data) => data.preferences),
    onSuccess: (preferences) => {
      queryClient.setQueryData(PREF_KEY, preferences);
      void queryClient.invalidateQueries({ queryKey: ["collaboration", "opportunities"] });
    },
  });
}

export function useSuggestedContributors(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: ["collaboration", "suggested-contributors", workspaceId],
    queryFn: () =>
      api.get<{ contributors: SuggestedContributor[]; needsDeclared: boolean }>(
        `/collaboration/workspaces/${workspaceId}/suggested-contributors`,
      ),
    enabled,
  });
}

/** Keeps the invitation list in sync after inviting a suggested contributor. */
export function useInvalidateSuggestions(workspaceId: string) {
  const queryClient = useQueryClient();
  return useCallback(() => {
    void queryClient.invalidateQueries({
      queryKey: ["collaboration", "suggested-contributors", workspaceId],
    });
  }, [queryClient, workspaceId]);
}
