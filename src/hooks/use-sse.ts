"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { NotificationRecord } from "@/server/notifications/notification.service";

export interface UseSSEResult {
  connected: boolean;
  unreadCount: number;
  latestBatch: NotificationRecord[];
  /** Trigger a manual reconnect (e.g. after a network change). */
  reconnect(): void;
}

export interface UseSSEOptions {
  enabled?: boolean;
  onNotification?(notification: NotificationRecord): void;
}

const RECONNECT_DELAYS = [1_000, 2_000, 4_000, 8_000, 15_000];

/**
 * React hook for live notifications over Server-Sent Events.
 * - Reconnects automatically with exponential backoff.
 * - Resumes from the last seen id so no notifications are missed across reconnects.
 * - Works with the browser's native EventSource (no extra deps).
 */
export function useSSE(options: UseSSEOptions = {}): UseSSEResult {
  const { enabled = true, onNotification } = options;

  const [connected, setConnected] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [latestBatch, setLatestBatch] = useState<NotificationRecord[]>([]);

  const lastIdRef = useRef<string | null>(null);
  const reconnectAttempt = useRef(0);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sourceRef = useRef<EventSource | null>(null);
  const callbackRef = useRef(onNotification);
  callbackRef.current = onNotification;

  const disconnect = useCallback(() => {
    if (reconnectTimer.current) {
      clearTimeout(reconnectTimer.current);
      reconnectTimer.current = null;
    }
    if (sourceRef.current) {
      sourceRef.current.close();
      sourceRef.current = null;
    }
    setConnected(false);
  }, []);

  const connect = useCallback(() => {
    if (!enabled) return;
    if (typeof window === "undefined" || typeof EventSource === "undefined") return;

    disconnect();

    const params = new URLSearchParams();
    if (lastIdRef.current) params.set("lastId", lastIdRef.current);
    const url = `/api/v1/notifications/stream${params.toString() ? `?${params.toString()}` : ""}`;

    const source = new EventSource(url, { withCredentials: true });
    sourceRef.current = source;

    source.addEventListener("connected", (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as { count?: number };
        setUnreadCount(data.count ?? 0);
      } catch {
        // ignore
      }
      setConnected(true);
      reconnectAttempt.current = 0;
    });

    source.addEventListener("unread_count", (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as { count: number };
        setUnreadCount(data.count);
      } catch {
        // ignore
      }
    });

    source.addEventListener("notifications", (event) => {
      try {
        const notifications = JSON.parse((event as MessageEvent).data) as NotificationRecord[];
        if (notifications.length > 0) {
          setLatestBatch(notifications);
          const newest = notifications[notifications.length - 1];
          if (newest) lastIdRef.current = newest.id;
          for (const n of notifications) callbackRef.current?.(n);
        }
        if ((event as MessageEvent).lastEventId) {
          lastIdRef.current = (event as MessageEvent).lastEventId;
        }
      } catch {
        // ignore
      }
    });

    source.addEventListener("error", () => {
      // EventSource auto-reconnects; we only step in when readyState is CLOSED.
      if (source.readyState === EventSource.CLOSED) {
        const delay =
          RECONNECT_DELAYS[Math.min(reconnectAttempt.current, RECONNECT_DELAYS.length - 1)]!;
        reconnectAttempt.current += 1;
        reconnectTimer.current = setTimeout(() => connect(), delay);
      }
      setConnected(false);
    });
  }, [enabled, disconnect]);

  const reconnect = useCallback(() => {
    reconnectAttempt.current = 0;
    connect();
  }, [connect]);

  useEffect(() => {
    connect();
    return disconnect;
  }, [connect, disconnect]);

  // Pause the stream when the tab is hidden to save resources.
  useEffect(() => {
    if (typeof document === "undefined") return;
    const onChange = () => {
      if (document.hidden) disconnect();
      else connect();
    };
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, [connect, disconnect]);

  return { connected, unreadCount, latestBatch, reconnect };
}
