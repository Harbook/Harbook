"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";

export interface AiQuota {
  periodStart: string;
  requestsUsed: number;
  requestsLimit: number;
  tokensUsed: number;
  tokensLimit: number;
  requestsRemaining: number;
  tokensRemaining: number;
  planKey: string | null;
  planName: string | null;
  provider: string;
  enabled: boolean;
  resetAt: string;
}

const KEY = ["ai", "quota"] as const;

export function useQuota(enabled = true) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: KEY,
    queryFn: () => api.get<{ quota: AiQuota }>("/ai/quota").then((data) => data.quota),
    enabled,
    staleTime: 30_000,
    retry: false,
  });

  return {
    quota: query.data,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
    /** Applies the remaining counters returned by a completed AI call. */
    applyUsage: (usage: { requestsRemaining: number; tokensRemaining: number }) => {
      queryClient.setQueryData<AiQuota>(KEY, (previous) =>
        previous
          ? {
              ...previous,
              requestsRemaining: usage.requestsRemaining,
              tokensRemaining: usage.tokensRemaining,
              requestsUsed: Math.max(0, previous.requestsLimit - usage.requestsRemaining),
              tokensUsed: Math.max(0, previous.tokensLimit - usage.tokensRemaining),
            }
          : previous,
      );
    },
    invalidate: () => queryClient.invalidateQueries({ queryKey: KEY }),
  };
}
