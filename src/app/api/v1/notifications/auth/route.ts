import { NextRequest, NextResponse } from "next/server";
import { pusherServer } from "@/server/calls/pusher.server";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("notifications:auth");

/**
 * Read socket_id + channel_name from either JSON or form-encoded bodies.
 * pusher-js sends form-encoded by default even when custom headers are set —
 * so we parse both to be safe.
 */
async function readPusherAuthBody(req: NextRequest): Promise<{
  socket_id: string;
  channel_name: string;
}> {
  const ct = req.headers.get("content-type") || "";

  if (ct.includes("application/json")) {
    const body = await req.json().catch(() => null);
    return {
      socket_id: typeof body?.socket_id === "string" ? body.socket_id : "",
      channel_name: typeof body?.channel_name === "string" ? body.channel_name : "",
    };
  }

  // Form-encoded (Pusher's default)
  const text = await req.text().catch(() => "");
  const params = new URLSearchParams(text);
  return {
    socket_id: params.get("socket_id") ?? "",
    channel_name: params.get("channel_name") ?? "",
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
  return NextResponse.json(authResponse);
}