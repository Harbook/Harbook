"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Pusher, { type Channel } from "pusher-js";
import { api } from "@/lib/api-client";
import { useAuth } from "@/hooks/use-auth";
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

    const key = process.env.NEXT_PUBLIC_PUSHER_KEY;
    const cluster = process.env.NEXT_PUBLIC_PUSHER_CLUSTER;
    if (!key || !cluster) {
      console.warn("[notifications] Pusher env vars missing — real-time disabled");
      return;
    }

    // CHANGE (pusher-auth): removed `auth: { headers: { "content-type":
    // "application/json" } }`. pusher-js sends the auth XHR as form-encoded;
    // XMLHttpRequest APPENDS a custom content-type to the default one
    // ("application/x-www-form-urlencoded, application/json"), which made
    // the server parse a form body as JSON and reject every subscription
    // with 400. The default transport works as-is: the endpoint is
    // same-origin, so the session cookie is sent automatically.
    const pusher = new Pusher(key, {
      cluster,
      authEndpoint: "/api/v1/notifications/auth",
    });

    pusher.connection.bind("disconnected", () => setConnected(false));
    pusher.connection.bind("error", () => setConnected(false));

    const channel: Channel = pusher.subscribe(`private-user-${user.id}`);

    channel.bind("pusher:subscription_succeeded", () => setConnected(true));
    channel.bind("pusher:subscription_error", () => setConnected(false));

    channel.bind("notification:new", (notification: NotificationRecord) => {
      setLatestBatch([notification]);
      onNotificationRef.current?.(notification);
    });

    channel.bind("notification:unread-count", (data: { count: number }) => {
      setPusherUnread(data.count);
    });

    return () => {
      channel.unbind_all();
      pusher.unsubscribe(`private-user-${user.id}`);
      pusher.disconnect();
      setConnected(false);
    };
  }, [user?.id]);

  const unreadCount = pusherUnread ?? initialUnread.data ?? 0;

  return { unreadCount, latestBatch, connected };
}
