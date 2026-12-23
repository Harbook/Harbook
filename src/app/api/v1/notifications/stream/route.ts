import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import {
  notificationsStream,
  formatSSEFrame,
  type SSEMessage,
} from "@/server/notifications/sse.service";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("notifications-stream");

/**
 * Server-Sent Events endpoint for live notifications.
 * Clients connect with EventSource; the server emits frames as they arrive.
 */
export async function GET(req: NextRequest): Promise<Response> {
  const token = req.cookies.get(ACCESS_TOKEN_COOKIE)?.value ?? getBearerToken(req);
  const payload = token ? await verifyAccessToken(token) : null;

  if (!payload) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const lastId = req.nextUrl.searchParams.get("lastId");

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const ac = new AbortController();

      req.signal.addEventListener("abort", () => ac.abort());

      try {
        for await (const message of notificationsStream(payload.sub, lastId, ac.signal)) {
          if (ac.signal.aborted) break;
          controller.enqueue(encoder.encode(formatSSEFrame(message)));
        }
      } catch (error) {
        logger.warn({ err: error, userId: payload.sub }, "SSE stream error");
      } finally {
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no", // nginx
    },
  });
}

function getBearerToken(req: NextRequest): string | null {
  const header = req.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

export type { SSEMessage };
