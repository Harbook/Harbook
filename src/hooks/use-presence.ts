"use client";

import { useCallback, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import { useAuth } from "@/hooks/use-auth";

export interface PresenceEntry {
  online: boolean;
  lastSeenAt: string | null;
}

const HEARTBEAT_INTERVAL_MS = 30_000;
const PRESENCE_POLL_MS = 20_000;

/**
 * CHANGE (presence): announces the current user as online.
 *
 * Beats immediately on mount, every 30s while the tab is visible, and again
 * the moment the tab becomes visible. When the tab is hidden we simply stop
 * beating — the Redis TTL (70s) flips the user to offline on its own, so no
 * explicit "going offline" request is needed (and none would survive a tab
 * kill anyway). Worst-case offline detection lag: ~90s.
 */
export function usePresenceHeartbeat(): void {
  const { user } = useAuth();

  useEffect(() => {
    if (!user?.id) return;

    const beat = () => {
      if (document.visibilityState !== "visible") return;
      void api.post("/presence/heartbeat", {}).catch(() => undefined);
    };

    beat();
    const id = setInterval(beat, HEARTBEAT_INTERVAL_MS);
    const onVisibility = () => {
      if (document.visibilityState === "visible") beat();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [user?.id]);
}

/**
 * CHANGE (presence): watches online/last-seen state for a set of users.
 * The query key is the SORTED id list, so re-renders that pass a new array
 * with the same members neither refetch nor thrash the cache.
 */
export function usePresence(userIds: string[]) {
  const key = useMemo(() => [...userIds].sort().join(","), [userIds]);
  const ids = useMemo(() => (key ? key.split(",") : []), [key]);

  const query = useQuery({
    queryKey: ["presence", key],
    queryFn: () =>
      api
        .post<{ presence: Record<string, PresenceEntry> }>("/presence", { userIds: ids })
        .then((d) => d.presence),
    enabled: ids.length > 0,
    refetchInterval: PRESENCE_POLL_MS,
    staleTime: 15_000,
  });

  const isOnline = useCallback(
    (id: string) => Boolean(query.data?.[id]?.online),
    [query.data],
  );
  const lastSeenAt = useCallback(
    (id: string) => query.data?.[id]?.lastSeenAt ?? null,
    [query.data],
  );

  return { isOnline, lastSeenAt };
}