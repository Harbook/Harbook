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
/**
 * CHANGE (db-load): 20s → 45s. Presence is a green dot, not a live counter —
 * a 45s refresh is imperceptible while cutting Redis commands by more than half.
 */
const PRESENCE_POLL_MS = 45_000;

/**
 * CHANGE (db-load): one heartbeat per TAB, not per mounted component.
 *
 * usePresenceHeartbeat is called from both the notification bell and the
 * messenger shell. Each call used to start its own 30s interval, so the same
 * user could beat two or three times per cycle — multiplying Upstash commands
 * for zero benefit. A module-level owner token guarantees a single interval;
 * the last mounting component takes ownership and releases it on unmount.
 */
let heartbeatOwner: symbol | null = null;

/**
 * Announces the current user as online.
 *
 * Beats immediately on mount, every 30s while the tab is VISIBLE, and again the
 * moment the tab becomes visible. Hidden tabs stop beating entirely — the Redis
 * TTL (70s) flips the user to offline on its own, so no explicit "going offline"
 * request is needed (and none would survive a tab kill anyway).
 */
export function usePresenceHeartbeat(): void {
  const { user } = useAuth();

  useEffect(() => {
    if (!user?.id) return;
    if (typeof document === "undefined") return;

    const owner = Symbol("presence-heartbeat");
    heartbeatOwner = owner;

    const beat = () => {
      // Only the current owner beats, and only while the tab is visible.
      if (heartbeatOwner !== owner) return;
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
      if (heartbeatOwner === owner) heartbeatOwner = null;
    };
  }, [user?.id]);
}

/**
 * Watches online/last-seen state for a set of users.
 * The query key is the SORTED id list, so re-renders that pass a new array
 * with the same members neither refetch nor thrash the cache.
 *
 * CHANGE (db-load): polling pauses in background tabs and the cache lives
 * almost as long as the interval, so remounting a component reuses the last
 * answer instead of firing a fresh request.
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
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
    staleTime: 40_000,
    gcTime: 5 * 60_000,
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