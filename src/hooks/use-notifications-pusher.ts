"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import { useAuth } from "@/hooks/use-auth";
import { getPusherClient, subscribeShared } from "@/lib/pusher-client";
import type { NotificationRecord } from "@/server/notifications/notification.service";

interface UseNotificationsPusherOptions {
  onNotification?(notification: NotificationRecord): void;
}

/**
 * Real-time notification listener backed by Pusher Channels.
 *
 * Replaces the previous SSE stream that polled the database every 1.5s per
 * connected user. Pusher pushes events as they happen — zero polling.
 *
 * Initial unread count is fetched once via React Query; Pusher events
 * override it in real time as new notifications arrive or are marked read.
 *
 * CHANGE (db-load): rides the shared tab-wide Pusher connection instead of
 * opening its own socket. The `private-user-{id}` channel is now shared with
 * the messenger's conversation-list listener, so teardown unbinds ONLY this
 * hook's handlers and releases its reference — it must never disconnect the
 * socket or unbind_all the channel.
 */
export function useNotificationsPusher(options: UseNotificationsPusherOptions = {}) {
  const { user } = useAuth();
  const [pusherUnread, setPusherUnread] = useState<number | null>(null);
  const [latestBatch, setLatestBatch] = useState<NotificationRecord[]>([]);
  const [connected, setConnected] = useState(false);
  const onNotificationRef = useRef(options.onNotification);
  onNotificationRef.current = options.onNotification;

  // Initial unread count snapshot (once per session / user).
  const initialUnread = useQuery({
    queryKey: ["notifications", "unread-count"],
    queryFn: () =>
      api
        .get<{ unreadCount: number }>("/notifications", { query: { unreadCount: true } })
        .then((d) => d.unreadCount),
    enabled: Boolean(user?.id),
    staleTime: 60_000,
  });

  useEffect(() => {
    if (!user?.id) return;

    const pusher = getPusherClient();
    if (!pusher) return;

    const subscription = subscribeShared(`private-user-${user.id}`);
    if (!subscription) return;
    const { channel, release } = subscription;

    // Seed from the live socket state so a warm connection does not flash the
    // "offline" dot on remount.
    setConnected(pusher.connection.state === "connected");

    const onConnected = () => setConnected(true);
    const onDisconnected = () => setConnected(false);
    pusher.connection.bind("connected", onConnected);
    pusher.connection.bind("disconnected", onDisconnected);
    pusher.connection.bind("error", onDisconnected);

    const onSubscribed = () => setConnected(true);
    const onSubscriptionError = () => setConnected(false);
    const onNew = (notification: NotificationRecord) => {
      setLatestBatch([notification]);
      onNotificationRef.current?.(notification);
    };
    const onUnread = (data: { count: number }) => setPusherUnread(data.count);

    channel.bind("pusher:subscription_succeeded", onSubscribed);
    channel.bind("pusher:subscription_error", onSubscriptionError);
    channel.bind("notification:new", onNew);
    channel.bind("notification:unread-count", onUnread);

    return () => {
      channel.unbind("pusher:subscription_succeeded", onSubscribed);
      channel.unbind("pusher:subscription_error", onSubscriptionError);
      channel.unbind("notification:new", onNew);
      channel.unbind("notification:unread-count", onUnread);
      release();

      pusher.connection.unbind("connected", onConnected);
      pusher.connection.unbind("disconnected", onDisconnected);
      pusher.connection.unbind("error", onDisconnected);
      setConnected(false);
    };
  }, [user?.id]);

  const unreadCount = pusherUnread ?? initialUnread.data ?? 0;

  return { unreadCount, latestBatch, connected };
}