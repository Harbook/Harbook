import { NextRequest, NextResponse } from "next/server";
import { pusherServer } from "@/server/calls/pusher.server";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("notifications:auth");

/**
 * CHANGE (pusher-auth): decode socket_id + channel_name from the raw body
 * instead of branching on the Content-Type header.
 *
 * Root cause of the production 400s ("Missing socket_id or channel_name"):
 * pusher-js v8 always sends the auth request as an XHR with an
 * `application/x-www-form-urlencoded` body. When the client ALSO sets a
 * custom `content-type: application/json` auth header, XMLHttpRequest
 * *appends* it to the default value instead of replacing it, producing:
 *
 *   content-type: "application/x-www-form-urlencoded, application/json"
 *
 * The previous implementation matched `application/json` first and called
 * req.json() on a form-encoded body. That threw, both fields resolved to
 * empty strings, and every private-channel subscription failed with 400 —
 * which in turn caused the "WebSocket is closed before the connection is
 * established" errors on the client.
 *
 * New strategy (transport-agnostic):
 *   1. Read the body exactly once as text (a Request body can only be
 *      consumed once — calling req.json() after req.text() would throw).
 *   2. Try form-encoded decoding first (pusher-js default transport).
 *   3. Fall back to JSON for custom authorizers that genuinely send JSON.
 */
async function readPusherAuthBody(req: NextRequest): Promise<{
  socket_id: string;
  channel_name: string;
}> {
  const text = await req.text().catch(() => "");

  // Form-encoded first: "socket_id=123.456&channel_name=private-user-xyz".
  const params = new URLSearchParams(text);
  let socketId = params.get("socket_id");
  let channelName = params.get("channel_name");

  // JSON fallback — only reached when form decoding found nothing useful
  // (URLSearchParams over a JSON string yields no matching keys).
  if (!socketId || !channelName) {
    try {
      const body = JSON.parse(text) as Record<string, unknown>;
      socketId = typeof body.socket_id === "string" ? body.socket_id : socketId;
      channelName =
        typeof body.channel_name === "string" ? body.channel_name : channelName;
    } catch {
      // Body is neither form-encoded nor JSON — fall through to the 400 below.
    }
  }

  return {
    socket_id: socketId ?? "",
    channel_name: channelName ?? "",
  };
}

/**
 * POST /api/v1/notifications/auth
 *
 * Raw route handler (not using withApi) because Pusher sends form-encoded
 * bodies which would fail withApi's JSON body validation.
 *
 * Authorizes a user to subscribe to `private-user-{userId}`. The userId in
 * the channel MUST match the authenticated session — otherwise anyone could
 * spy on another user's inbox.
 */
export async function POST(req: NextRequest): Promise<Response> {
  const token = req.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { socket_id, channel_name } = await readPusherAuthBody(req);
  if (!socket_id || !channel_name) {
    logger.warn(
      { contentType: req.headers.get("content-type") },
      "Missing socket_id or channel_name",
    );
    return NextResponse.json(
      { error: "Missing socket_id or channel_name" },
      { status: 400 },
    );
  }

  const match = channel_name.match(/^private-user-(.+)$/);
  if (!match || match[1] !== session.sub) {
    return NextResponse.json({ error: "Invalid channel" }, { status: 403 });
  }

  const authResponse = pusherServer.authorizeChannel(socket_id, channel_name);
  logger.debug({ channel: channel_name }, "Pusher channel authorized");
  return NextResponse.json(authResponse);
}