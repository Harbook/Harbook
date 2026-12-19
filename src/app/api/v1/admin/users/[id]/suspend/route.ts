import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { notFound, badRequest } from "@/server/core/errors";
import { invalidateAuthCache } from "@/server/core/context";
import { createLogger } from "@/server/core/logger";
import { revokeAllUserSessions } from "@/server/auth/session.service";

const logger = createLogger("admin:users:suspend");

type Params = { id: string };

const schema = z.object({
  reason: z.string().trim().min(1).max(500),
});

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const { reason } = await parseBody(req, schema);

    const user = await prisma.user.findUnique({ where: { id }, include: { role: true } });
    if (!user) throw notFound("User not found");

    if (user.role.key === "ADMIN") {
      throw badRequest("Cannot suspend an admin");
    }

    await prisma.user.update({ where: { id }, data: { status: "SUSPENDED" } });
    await revokeAllUserSessions(id);
    invalidateAuthCache(id);

    await prisma.moderationAction.create({
      data: {
        moderatorId: auth!.userId,
        action: "SUSPEND_USER",
        targetType: "USER",
        targetId: id,
        reason,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: auth!.userId,
        action: "user.suspended",
        targetType: "USER",
        targetId: id,
        metadata: { reason },
      },
    });

    logger.info({ actor: auth!.userId, target: id, reason }, "User suspended");
    return ok({ suspended: true });
  },
  {
    auth: true,
    permissions: ["admin:moderation"],
    rateLimit: { limit: 20, windowSeconds: 60, name: "admin:users:suspend" },
  },
);
