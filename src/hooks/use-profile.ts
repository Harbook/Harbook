"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import { useAuth } from "@/hooks/use-auth";

export interface MyProfile {
  id: string;
  email: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
  coverUrl: string | null;
  bio: string | null;
  locale: string;
  timezone: string;
  roleKey: string;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  createdAt: string;
  preferences: Record<string, unknown>;
}

export interface ProfilePatch {
  name?: string | null;
  username?: string;
  bio?: string | null;
  avatarUrl?: string | null;
  coverUrl?: string | null;
  locale?: string;
  timezone?: string;
}

const KEY = ["users", "me"] as const;

export function useProfile() {
  const queryClient = useQueryClient();
  const { refreshUser } = useAuth();

  const query = useQuery({
    queryKey: KEY,
    queryFn: () => api.get<{ user: MyProfile }>("/users/me").then((data) => data.user),
  });

  const mutation = useMutation({
    mutationFn: (input: ProfilePatch) =>
      api.patch<{ user: MyProfile }>("/users/me", input).then((data) => data.user),
    onSuccess: async (user) => {
      queryClient.setQueryData(KEY, user);
      await refreshUser();
    },
  });

  return {
    profile: query.data,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
    update: mutation.mutateAsync,
    isSaving: mutation.isPending,
  };
}
