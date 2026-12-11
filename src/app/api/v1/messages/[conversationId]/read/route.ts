import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseParams, z } from "@/server/core/validation";
import { notFound, forbidden } from "@/server/core/errors";

type Params = { conversationId: string };

const conversationIdParamSchema = z.object({
  conversationId: z.string().min(1).max(64),
});

export const POST = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { conversationId } = parseParams(params, conversationIdParamSchema);
    const participant = await prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId, userId: auth!.userId } },
    });
    if (!participant) throw forbidden("You are not part of this conversation.");

    const lastMessage = await prisma.message.findFirst({
      where: { conversationId, deletedAt: null },
      orderBy: { createdAt: "desc" },
      select: { id: true, createdAt: true },
    });
    if (!lastMessage) throw notFound("Conversation has no messages.");

    await prisma.conversationParticipant.update({
      where: { conversationId_userId: { conversationId, userId: auth!.userId } },
      data: { lastReadAt: lastMessage.createdAt },
    });

    return ok({ read: true, lastReadAt: lastMessage.createdAt.toISOString() });
  },
  { auth: true, rateLimit: { limit: 60, windowSeconds: 60, name: "messages:mark-read" } },
);
