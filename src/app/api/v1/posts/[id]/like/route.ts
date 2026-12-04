import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseParams, z } from "@/server/core/validation";
import { notFound } from "@/server/core/errors";

type Params = { id: string };
const paramsSchema = z.object({ id: z.string().min(1).max(64) });

export const POST = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, paramsSchema);
    const post = await prisma.post.findUnique({ where: { id } });
    if (!post) throw notFound("Post not found");

    await prisma.like.upsert({
      where: {
        userId_targetType_targetId: { userId: auth!.userId, targetType: "POST", targetId: id },
      },
      update: {},
      create: { userId: auth!.userId, targetType: "POST", targetId: id },
    });
    await prisma.post.update({ where: { id }, data: { likeCount: { increment: 1 } } });

    return ok({ liked: true });
  },
  { auth: true, rateLimit: { limit: 120, windowSeconds: 60, name: "posts:like" } },
);

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, paramsSchema);
    await prisma.like.deleteMany({
      where: { userId: auth!.userId, targetType: "POST", targetId: id },
    });
    await prisma.post.update({
      where: { id },
      data: { likeCount: { decrement: 1 } },
    });
    return ok({ liked: false });
  },
  { auth: true, rateLimit: { limit: 120, windowSeconds: 60, name: "posts:unlike" } },
);
