import { prisma } from "@/server/database/prisma";
// import { createLogger } from "@/server/core/logger";
import type { NotificationRecord } from "./notification.service";

// const logger = createLogger("sse-service");

export interface SSEMessage<T = unknown> {
  event: string;
  data: T;
  id?: string;
  retry?: number;
}

/**
 * Union of every payload the notification stream can emit:
 * - connected: unread count snapshot
 * - notifications: array of records
 * - unread_count: unread count update
 * - ping: heartbeat timestamp
 */
export type NotificationsStreamPayload = NotificationRecord[] | { count: number } | { t: number };

const POLL_INTERVAL_MS = 1_500;
const MAX_WAIT_MS = 8_000;

export async function* notificationsStream(
  userId: string,
  lastId: string | null,
  signal: AbortSignal,
): AsyncGenerator<SSEMessage<NotificationsStreamPayload>> {
  // Initial "connected" frame so clients can show the indicator.
  yield {
    event: "connected",
    data: { count: await prisma.notification.count({ where: { userId, readAt: null } }) },
  };

  let cursor = lastId;

  while (!signal.aborted) {
    const newer = await prisma.notification.findMany({
      where: {
        userId,
        ...(cursor ? { id: { not: cursor } } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 20,
    });

    // Keep only rows newer than the cursor (by createdAt).
    let cursorDate: Date | null = null;
    if (cursor) {
      const cursorRow = await prisma.notification.findUnique({
        where: { id: cursor },
        select: { createdAt: true },
      });
      cursorDate = cursorRow?.createdAt ?? null;
    }
    const fresh = cursorDate ? newer.filter((n) => n.createdAt > cursorDate) : newer;

    if (fresh.length > 0) {
      const sorted = fresh.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      yield {
        event: "notifications",
        data: sorted.map(mapRecord),
        id: sorted[sorted.length - 1]!.id,
      };
      cursor = sorted[sorted.length - 1]!.id;

      const unread = await prisma.notification.count({ where: { userId, readAt: null } });
      yield { event: "unread_count", data: { count: unread } };
    } else {
      // Heartbeat to keep the connection alive through proxies.
      yield { event: "ping", data: { t: Date.now() } };
    }

    await sleep(POLL_INTERVAL_MS, signal);
    if (signal.aborted) return;

    // Safety budget: Vercel serverless functions terminate after ~10s.
    // Break and let the client reconnect.
    if (Date.now() % MAX_WAIT_MS < POLL_INTERVAL_MS && fresh.length === 0) {
      return;
    }
  }
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function mapRecord(row: {
  id: string;
  type: string;
  title: string;
  body: string | null;
  data: unknown;
  readAt: Date | null;
  createdAt: Date;
}): NotificationRecord {
  return {
    id: row.id,
    type: row.type as NotificationRecord["type"],
    title: row.title,
    body: row.body,
    data: asRecord(row.data),
    readAt: row.readAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Helper: format an SSE frame (used in the route handler). */
export function formatSSEFrame(message: SSEMessage): string {
  const lines: string[] = [];
  if (message.id) lines.push(`id: ${message.id}`);
  if (message.event) lines.push(`event: ${message.event}`);
  if (typeof message.retry === "number") lines.push(`retry: ${message.retry}`);
  const payload = typeof message.data === "string" ? message.data : JSON.stringify(message.data);
  for (const line of payload.split("\n")) lines.push(`data: ${line}`);
  lines.push("");
  lines.push("");
  return lines.join("\n");
}
