import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok, paginated } from "@/server/core/response";
import { idParamSchema, paginationQuerySchema, parseBody, parseParams, parseQuery, z } from "@/server/core/validation";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { notFound, badRequest } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("admin:dmca");

type Params = { id: string };

const querySchema = paginationQuerySchema.extend({
  status: z.enum(["RECEIVED", "UNDER_REVIEW", "COUNTER_NOTICE", "RESOLVED", "REJECTED"]).optional(),
});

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

export const GET = withApi(
  async (req: NextRequest) => {
    const query = parseQuery(req, querySchema);
    const { page, pageSize, skip, take } = getPagination(query);
    const where = query.status ? { status: query.status } : {};
    const [rows, total] = await Promise.all([
      prisma.dmcaCase.findMany({ where, skip, take, orderBy: { createdAt: "desc" }, select }),
      prisma.dmcaCase.count({ where }),
    ]);
    return paginated(rows, paginatedResult(rows, total, page, pageSize).meta);
  },
  { auth: true, permissions: ["admin:dmca"] },
);

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, resolveSchema);
    const existing = await prisma.dmcaCase.findUnique({ where: { id }, select: { id: true, targetType: true, targetId: true, status: true } });
    if (!existing) throw notFound("DMCA case not found");

    // Soft takedown: archive the target.
    if (input.takeDown && input.status === "RESOLVED") {
      if (existing.targetType === "ARTICLE") {
        await prisma.article.update({ where: { id: existing.targetId }, data: { status: "UNPUBLISHED" } });
      } else if (existing.targetType === "BOOK") {
        await prisma.book.update({ where: { id: existing.targetId }, data: { status: "UNPUBLISHED" } });
      } else if (existing.targetType === "CHAPTER") {
        await prisma.chapter.update({ where: { id: existing.targetId }, data: { status: "UNPUBLISHED" } });
      } else if (existing.targetType === "POST") {
        await prisma.post.update({ where: { id: existing.targetId }, data: { deletedAt: new Date() } });
      } else if (existing.targetType === "COMMENT") {
        await prisma.comment.update({ where: { id: existing.targetId }, data: { status: "DELETED", deletedAt: new Date() } });
      } else {
        throw badRequest("Cannot take down this target type");
      }
      logger.info({ caseId: id, targetType: existing.targetType, targetId: existing.targetId }, "DMCA takedown applied");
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
  { auth: true, permissions: ["admin:dmca"], rateLimit: { limit: 30, windowSeconds: 60, name: "admin:dmca:resolve" } },
);