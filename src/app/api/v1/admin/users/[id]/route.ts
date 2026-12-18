import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { badRequest, notFound } from "@/server/core/errors";
import { invalidateAuthCache } from "@/server/core/context";
import { revokeAllUserSessions } from "@/server/auth/session.service";
import { ROLE_KEYS } from "@/config/permissions";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("admin:users:update");

type Params = { id: string };

const updateSchema = z
  .object({
    status: z.enum(["ACTIVE", "PENDING", "SUSPENDED", "BANNED", "DELETED"]).optional(),
    roleKey: z.enum(ROLE_KEYS).optional(),
    email: z.string().email().optional(),
    name: z.string().trim().max(100).nullish(),
    username: z
      .string()
      .trim()
      .min(3)
      .max(30)
      .regex(/^[a-z0-9_]+$/)
      .optional(),
    revokeSessions: z.boolean().optional(),
    reason: z.string().trim().max(500).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one field to update.",
  });

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, updateSchema);

    const existing = await prisma.user.findUnique({
      where: { id },
      include: { role: { select: { key: true } } },
    });
    if (!existing) throw notFound("User not found");

    // Self-protection: admins cannot ban or demote themselves via this endpoint.
    if (auth!.userId === id) {
      if (input.status && input.status !== existing.status) {
        throw badRequest("Use your own settings to change your account status.", {
          field: "status",
        });
      }
      if (input.roleKey && input.roleKey !== existing.role.key) {
        throw badRequest("Cannot change your own role.", { field: "roleKey" });
      }
    }

    // Last-admin protection.
    if (existing.role.key === "ADMIN" && input.roleKey && input.roleKey !== "ADMIN") {
      const remainingAdmins = await prisma.user.count({
        where: { role: { key: "ADMIN" }, NOT: { id } },
      });
      if (remainingAdmins === 0) {
        throw badRequest("Cannot demote the last admin on the platform.");
      }
    }

    if (input.username && input.username !== existing.username) {
      const taken = await prisma.user.findUnique({ where: { username: input.username } });
      if (taken) throw badRequest("Username already taken.", { field: "username" });
    }

    if (input.email && input.email !== existing.email) {
      const taken = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
      if (taken) throw badRequest("Email already in use.", { field: "email" });
    }

    const roleUpdate = input.roleKey
      ? await prisma.role.findUnique({ where: { key: input.roleKey }, select: { id: true } })
      : null;

    const data = {
      ...(input.status ? { status: input.status } : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.username ? { username: input.username } : {}),
      ...(input.email ? { email: input.email.toLowerCase() } : {}),
      ...(roleUpdate ? { roleId: roleUpdate.id } : {}),
    };

    const updated = await prisma.user.update({ where: { id }, data });

    if (input.revokeSessions) {
      await revokeAllUserSessions(id);
    }
    invalidateAuthCache(id);

    await prisma.auditLog.create({
      data: {
        actorId: auth!.userId,
        action: "admin.user.updated",
        targetType: "USER",
        targetId: id,
        metadata: {
          changes: input,
          reason: input.reason ?? null,
          previousStatus: existing.status,
          previousRole: existing.role.key,
        },
      },
    });

    logger.info({ actor: auth!.userId, target: id, changes: input }, "Admin updated user");

    return ok({ updated: true, userId: updated.id });
  },
  {
    auth: true,
    permissions: ["admin:users"],
    rateLimit: { limit: 60, windowSeconds: 60, name: "admin:users:update" },
  },
);
