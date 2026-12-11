"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";

export interface AppPreferences {
  theme: "light" | "dark" | "system";
  readingFontSize: "sm" | "md" | "lg";
  emailDigest: "off" | "daily" | "weekly";
  compactLists: boolean;
  autoplayMedia: boolean;
}

export interface SettingsResponse {
  locale: string;
  timezone: string;
  preferences: AppPreferences;
}

export interface SettingsPatch {
  locale?: string;
  timezone?: string;
  preferences?: Partial<AppPreferences>;
}

const KEY = ["settings", "preferences"] as const;

export function useSettings() {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: KEY,
    queryFn: () => api.get<SettingsResponse>("/users/me/preferences"),
  });

  const mutation = useMutation({
    mutationFn: (input: SettingsPatch) =>
      api.patch<SettingsResponse>("/users/me/preferences", input),
    onSuccess: (data) => queryClient.setQueryData(KEY, data),
  });

  return {
    settings: query.data,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
    update: mutation.mutateAsync,
    isSaving: mutation.isPending,
  };
}
