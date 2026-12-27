import { NextRequest, NextResponse } from "next/server";
import { pusherServer } from "@/server/calls/pusher.server";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { prisma } from "@/server/database/prisma";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("messages:auth");

/**
 * CHANGE (db-load): Pusher channel authorizer for conversation events.
 *
 * Batch 1 started emitting `message:new` / `message:updated` /
 * `conversation:read` on `private-conversation-{id}`, but no route existed to
 * authorize that channel — every subscription would have failed with 403.
 * This closes that gap and mirrors the hardened calls/notifications handlers.
 *
 * Body parsing is transport-agnostic on purpose: pusher-js sends
 * form-encoded XHR, and a custom content-type header gets APPENDED (not
 * replaced) by XMLHttpRequest. Read the body once as text, try form-encoded
 * first, fall back to JSON.
 */
async function readPusherAuthBody(req: NextRequest): Promise<{
  socket_id: string;
  channel_name: string;
}> {
  const text = await req.text().catch(() => "");

  const params = new URLSearchParams(text);
  let socketId = params.get("socket_id");
  let channelName = params.get("channel_name");

  if (!socketId || !channelName) {
    try {
      const body = JSON.parse(text) as Record<string, unknown>;
      socketId = typeof body.socket_id === "string" ? body.socket_id : socketId;
      channelName =
        typeof body.channel_name === "string" ? body.channel_name : channelName;
    } catch {
      // Neither form-encoded nor JSON — fall through to the 400 below.
    }
  }

  return { socket_id: socketId ?? "", channel_name: channelName ?? "" };
}

/**
 * POST /api/v1/messages/auth
 *
 * Raw route handler (Pusher sends form-encoded bodies). Authorizes
 * `private-conversation-{conversationId}` only for participants.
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

  const match = channel_name.match(/^private-conversation-(.+)$/);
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