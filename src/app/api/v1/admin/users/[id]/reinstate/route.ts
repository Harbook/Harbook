import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams } from "@/server/core/validation";
import { notFound } from "@/server/core/errors";
import { invalidateAuthCache } from "@/server/core/context";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("admin:users:reinstate");

type Params = { id: string };

export const POST = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);

    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) throw notFound("User not found");

    await prisma.user.update({ where: { id }, data: { status: "ACTIVE" } });
    invalidateAuthCache(id);

    await prisma.moderationAction.create({
      data: {
        moderatorId: auth!.userId,
        action: "RESTORE",
        targetType: "USER",
        targetId: id,
      },
    });

    logger.info({ actor: auth!.userId, target: id }, "User reinstated");
    return ok({ reinstated: true });
  },
  {
    auth: true,
    permissions: ["admin:moderation"],
    rateLimit: { limit: 20, windowSeconds: 60, name: "admin:users:reinstate" },
  },
);
