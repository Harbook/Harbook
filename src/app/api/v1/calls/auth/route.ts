import { NextRequest, NextResponse } from "next/server";
import { pusherServer } from "@/server/calls/pusher.server";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { prisma } from "@/server/database/prisma";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("calls:auth");

/**
 * CHANGE (pusher-auth): decode socket_id + channel_name from the raw body
 * instead of branching on the Content-Type header.
 *
 * Mirrors the fix in src/app/api/v1/notifications/auth/route.ts — see the
 * full root-cause analysis there. Short version: pusher-js v8 sends a
 * form-encoded XHR body; a custom `content-type: application/json` auth
 * header gets APPENDED by XMLHttpRequest ("application/x-www-form-urlencoded,
 * application/json"), so the old header-based branch called req.json() on a
 * form-encoded body and every subscription failed with 400.
 *
 * The body is read exactly once as text, decoded as form-encoded first
 * (pusher-js default), with a JSON fallback for custom authorizers.
 */
async function readPusherAuthBody(req: NextRequest): Promise<{
  socket_id: string;
  channel_name: string;
}> {
  const text = await req.text().catch(() => "");

  // Form-encoded first: "socket_id=123.456&channel_name=private-call-xyz".
  const params = new URLSearchParams(text);
  let socketId = params.get("socket_id");
  let channelName = params.get("channel_name");

  // JSON fallback — only reached when form decoding found nothing useful.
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
 * POST /api/v1/calls/auth
 *
 * Raw route handler (Pusher sends form-encoded bodies). Authorizes
 * `private-call-{conversationId}` only for participants of that conversation.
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

  const match = channel_name.match(/^private-call-(.+)$/);
  if (!match) {
    return NextResponse.json({ error: "Invalid channel" }, { status: 403 });
  }
  const conversationId = match[1]!;

  const participant = await prisma.conversationParticipant.findUnique({
    where: {
      conversationId_userId: { conversationId, userId: session.sub },
    },
    select: { id: true },
  });
  if (!participant) {
    return NextResponse.json({ error: "Not a participant" }, { status: 403 });
  }

  const authResponse = pusherServer.authorizeChannel(socket_id, channel_name);
  logger.debug({ channel: channel_name }, "Pusher channel authorized");
  return NextResponse.json(authResponse);
}