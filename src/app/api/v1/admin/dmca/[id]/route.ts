import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { notFound, badRequest } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("admin:dmca");

type Params = { id: string };

const resolveSchema = z.object({
  status: z.enum(["RESOLVED", "REJECTED", "COUNTER_NOTICE"]),
  adminNotes: z.string().trim().max(2000).optional(),
  takeDown: z.boolean().optional(),
});

const select = {
  id: true,
  claimantName: true,
  claimantEmail: true,
  claimantPhone: true,
  originalWorkUrl: true,
  targetType: true,
  targetId: true,
  description: true,
  signature: true,
  goodFaith: true,
  accurate: true,
  status: true,
  adminNotes: true,
  resolvedAt: true,
  createdAt: true,
  updatedAt: true,
  handledBy: { select: { id: true, username: true, name: true } },
};

export const GET = withApi<Params>(
  async (_req, { params }) => {
    // Next.js 15: params is a Promise, so we must await it
    const resolvedParams = await params;
    const { id } = parseParams(resolvedParams, idParamSchema);

    const dmcaCase = await prisma.dmcaCase.findUnique({
      where: { id },
      include: {
        handledBy: { select: { id: true, username: true, name: true } },
      },
    });

    if (!dmcaCase) throw notFound("DMCA case not found");

    let target: unknown = null;
    if (dmcaCase.targetType === "ARTICLE") {
      target = await prisma.article.findUnique({
        where: { id: dmcaCase.targetId },
        include: {
          author: {
            select: { id: true, username: true, name: true, avatarUrl: true, email: true },
          },
        },
      });
    } else if (dmcaCase.targetType === "BOOK") {
      target = await prisma.book.findUnique({
        where: { id: dmcaCase.targetId },
        include: {
          author: {
            select: { id: true, username: true, name: true, avatarUrl: true, email: true },
          },
        },
      });
    } else if (dmcaCase.targetType === "CHAPTER") {
      target = await prisma.chapter.findUnique({
        where: { id: dmcaCase.targetId },
        include: {
          book: {
            include: {
              author: {
                select: { id: true, username: true, name: true, avatarUrl: true, email: true },
              },
            },
          },
        },
      });
    } else if (dmcaCase.targetType === "POST") {
      target = await prisma.post.findUnique({
        where: { id: dmcaCase.targetId },
        include: {
          author: {
            select: { id: true, username: true, name: true, avatarUrl: true, email: true },
          },
        },
      });
    } else if (dmcaCase.targetType === "COMMENT") {
      target = await prisma.comment.findUnique({
        where: { id: dmcaCase.targetId },
        include: {
          author: {
            select: { id: true, username: true, name: true, avatarUrl: true, email: true },
          },
        },
      });
    }

    return ok({ case: dmcaCase, target });
  },
  { auth: true, permissions: ["admin:dmca"] },
);

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    // Next.js 15: params is a Promise, so we must await it
    const resolvedParams = await params;
    const { id } = parseParams(resolvedParams, idParamSchema);
    const input = await parseBody(req, resolveSchema);

    const existing = await prisma.dmcaCase.findUnique({
      where: { id },
      select: { id: true, targetType: true, targetId: true, status: true },
    });

    if (!existing) throw notFound("DMCA case not found");

    // Soft takedown: archive the target.
    if (input.takeDown && input.status === "RESOLVED") {
      if (existing.targetType === "ARTICLE") {
        await prisma.article.update({
          where: { id: existing.targetId },
          data: { status: "UNPUBLISHED" },
        });
      } else if (existing.targetType === "BOOK") {
        await prisma.book.update({
          where: { id: existing.targetId },
          data: { status: "UNPUBLISHED" },
        });
      } else if (existing.targetType === "CHAPTER") {
        await prisma.chapter.update({
          where: { id: existing.targetId },
          data: { status: "UNPUBLISHED" },
        });
      } else if (existing.targetType === "POST") {
        await prisma.post.update({
          where: { id: existing.targetId },
          data: { deletedAt: new Date() },
        });
      } else if (existing.targetType === "COMMENT") {
        await prisma.comment.update({
          where: { id: existing.targetId },
          data: { status: "DELETED", deletedAt: new Date() },
        });
      } else {
        throw badRequest("Cannot take down this target type");
      }
      logger.info(
        { caseId: id, targetType: existing.targetType, targetId: existing.targetId },
        "DMCA takedown applied",
      );
    }

    const updated = await prisma.dmcaCase.update({
      where: { id },
      data: {
        status: input.status,
        adminNotes: input.adminNotes ?? null,
        handledById: auth!.userId,
        resolvedAt: input.status === "RESOLVED" || input.status === "REJECTED" ? new Date() : null,
        updatedAt: new Date(),
      },
      select,
    });

    logger.info({ caseId: id, actor: auth!.userId, status: input.status }, "DMCA case resolved");
    return ok({ case: updated });
  },
  {
    auth: true,
    permissions: ["admin:dmca"],
    rateLimit: { limit: 30, windowSeconds: 60, name: "admin:dmca:resolve" },
  },
);
