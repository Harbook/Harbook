"use client";

import { useEffect, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import { subscribeShared } from "@/lib/pusher-client";

/**
 * CHANGE (db-load): realtime-first messenger sync.
 *
 * Before: the thread polled every 5s (≈7 queries + 1 UPDATE per hit) and the
 * conversation list every 15s (2 + N queries). An open messenger therefore
 * kept the Neon compute permanently awake and burned the CU-hour allowance.
 *
 * Now: Pusher events invalidate the exact queries that changed (instant, faster
 * than the old 5s wait), and ONE cheap fingerprint probe every 30s covers every
 * conversation as a safety net. An idle messenger generates ~2 requests/minute
 * instead of ~150, so the database can auto-suspend.
 *
 * CHANGE (db-load-3): subscriptions are reference-counted through the shared
 * client, so sharing `private-user-{id}` with the notification bell is safe.
 */

export interface ConversationFingerprint {
  lastMessageAt: string;
  otherLastReadAt: string | null;
  unreadCount: number;
  muted: boolean;
}

const PROBE_INTERVAL_MS = 30_000;

/**
 * Subscribe to one channel on the shared connection and unbind on unmount.
 * Handlers live in a ref so re-renders never resubscribe (which would cost a
 * fresh auth round-trip and could drop events mid-flight).
 */
function useChannel(
  channelName: string | null,
  bindings: Record<string, (data: never) => void>,
): void {
  const handlersRef = useRef(bindings);
  handlersRef.current = bindings;

  useEffect(() => {
    if (!channelName) return;
    const subscription = subscribeShared(channelName);
    if (!subscription) return;
    const { channel, release } = subscription;

    const bound = Object.keys(handlersRef.current).map((event) => {
      const fn = (data: unknown) => handlersRef.current[event]?.(data as never);
      channel.bind(event, fn);
      return { event, fn };
    });

    return () => {
      for (const { event, fn } of bound) channel.unbind(event, fn);
      release();
    };
  }, [channelName]);
}

export interface ConversationChannelHandlers {
  onMessage?(data: {
    conversationId: string;
    messageId: string;
    senderId: string;
    createdAt: string;
  }): void;
  onUpdated?(data: { conversationId: string; messageId: string }): void;
  onRead?(data: { conversationId: string; by: string; readAt: string }): void;
}

/** Live events for the currently open thread. */
export function useConversationChannel(
  conversationId: string | null,
  handlers: ConversationChannelHandlers,
): void {
  const ref = useRef(handlers);
  ref.current = handlers;

  useChannel(conversationId ? `private-conversation-${conversationId}` : null, {
    "message:new": (data: {
      conversationId: string;
      messageId: string;
      senderId: string;
      createdAt: string;
    }) => ref.current.onMessage?.(data),
    "message:updated": (data: { conversationId: string; messageId: string }) =>
      ref.current.onUpdated?.(data),
    "conversation:read": (data: { conversationId: string; by: string; readAt: string }) =>
      ref.current.onRead?.(data),
  });
}

/**
 * Conversation-list events. Rides the user's existing private channel, so the
 * list refreshes without any new subscription cost.
 */
export function useConversationListChannel(
  userId: string | undefined,
  onUpdated: (data: { conversationId: string }) => void,
): void {
  const ref = useRef(onUpdated);
  ref.current = onUpdated;
  useChannel(userId ? `private-user-${userId}` : null, {
    "conversation:updated": (data: { conversationId: string }) => ref.current(data),
  });
}

/**
 * One fingerprint probe for every conversation the messenger cares about.
 * Fires `onChanged` only for ids whose fingerprint actually moved, and never
 * on the first load (the initial full fetch already has that data).
 */
export function useConversationProbe(
  ids: string[],
  onChanged: (changedIds: string[]) => void,
): void {
  const key = useMemo(() => [...ids].sort().join(","), [ids]);
  const list = useMemo(() => (key ? key.split(",") : []), [key]);

  const previousRef = useRef<Record<string, string>>({});
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;

  const query = useQuery({
    queryKey: ["messages", "sync", key],
    queryFn: () =>
      api
        .post<{ sync: Record<string, ConversationFingerprint> }>("/messages/sync", {
          ids: list,
        })
        .then((d) => d.sync),
    enabled: list.length > 0,
    refetchInterval: PROBE_INTERVAL_MS,
    refetchIntervalInBackground: false,
    // Returning to the tab catches up immediately — no perceived staleness.
    refetchOnWindowFocus: true,
    staleTime: 20_000,
    gcTime: 5 * 60_000,
  });

  useEffect(() => {
    const data = query.data;
    if (!data) return;

    const changed: string[] = [];
    const next: Record<string, string> = {};
    for (const [id, fp] of Object.entries(data)) {
      const signature = `${fp.lastMessageAt}|${fp.otherLastReadAt ?? ""}|${fp.unreadCount}|${fp.muted}`;
      next[id] = signature;
      const before = previousRef.current[id];
      if (before !== undefined && before !== signature) changed.push(id);
    }
    previousRef.current = next;

    if (changed.length > 0) onChangedRef.current(changed);
  }, [query.data]);
}