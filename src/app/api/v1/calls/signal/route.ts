import { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody, z } from "@/server/core/validation";
import { pusherServer } from "@/server/calls/pusher.server";
import { prisma } from "@/server/database/prisma";
import { forbidden } from "@/server/core/errors";

const bodySchema = z.object({
  conversationId: z.string().min(1).max(64),
  event: z.enum(["webrtc:offer", "webrtc:answer", "webrtc:ice-candidate"]),
  data: z.unknown(),
});

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const { conversationId, event, data } = await parseBody(req, bodySchema);

    const participant = await prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId, userId: auth!.userId } },
      select: { id: true },
    });
    if (!participant) throw forbidden();

    await pusherServer.trigger(
      `private-call-${conversationId}`,
      event,
      { ...(data as object), from: auth!.userId },
    );

    return ok({ sent: true });
  },
  { auth: true, permissions: ["messaging:use"] },
);