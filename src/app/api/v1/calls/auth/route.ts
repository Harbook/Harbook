import { NextRequest, NextResponse } from "next/server";
import { withApi } from "@/server/core/middleware";
import { parseBody, z } from "@/server/core/validation";
import { pusherServer } from "@/server/calls/pusher.server";
import { prisma } from "@/server/database/prisma";
import { forbidden } from "@/server/core/errors";

const bodySchema = z.object({
  socket_id: z.string().min(1),
  channel_name: z.string().min(1),
});

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const { socket_id, channel_name } = await parseBody(req, bodySchema);

    // Extract conversationId from channel name
    const match = channel_name.match(/^private-call-(.+)$/);
    if (!match) throw forbidden("Invalid channel");
    const conversationId = match[1]!;

    // Verify the user is a participant
    const participant = await prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId, userId: auth!.userId } },
      select: { id: true },
    });
    if (!participant) throw forbidden();

    const authResponse = pusherServer.authorizeChannel(socket_id, channel_name);
    // Pusher expects the raw response, not the { success, data } envelope
    return NextResponse.json(authResponse);
  },
  { auth: true },
);
