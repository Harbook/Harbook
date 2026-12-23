import { NextRequest, NextResponse } from "next/server";
import { pusherServer } from "@/server/calls/pusher.server";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { prisma } from "@/server/database/prisma";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("calls:auth");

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

  const text = await req.text().catch(() => "");
  const params = new URLSearchParams(text);
  return {
    socket_id: params.get("socket_id") ?? "",
    channel_name: params.get("channel_name") ?? "",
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
  return NextResponse.json(authResponse);
}