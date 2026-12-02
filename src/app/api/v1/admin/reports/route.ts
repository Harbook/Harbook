import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok, paginated } from "@/server/core/response";
import { idParamSchema, paginationQuerySchema, parseBody, parseParams, parseQuery, z } from "@/server/core/validation";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { notFound } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import { notifyReportOutcome } from "@/server/moderation/reports.service";

const logger = createLogger("admin:reports");

type Params = { id: string };

const querySchema = paginationQuerySchema.extend({
  status: z.enum(["OPEN", "IN_REVIEW", "RESOLVED", "DISMISSED"]).optional(),
  targetType: z.enum(["ARTICLE", "BOOK", "CHAPTER", "POST", "COMMENT", "USER", "PRODUCT", "DRAFT"]).optional(),
});

const resolveSchema = z.object({
  status: z.enum(["RESOLVED", "DISMISSED", "IN_REVIEW"]),
  resolution: z.string().trim().max(1000).optional(),
});

const select = {
  id: true,
  reason: true,
  details: true,
  status: true,
  resolution: true,
  targetType: true,
  targetId: true,
  createdAt: true,
  updatedAt: true,
  reporter: { select: { id: true, username: true, name: true, avatarUrl: true } },
  resolvedBy: { select: { id: true, username: true, name: true } },
};

export const GET = withApi(
  async (req: NextRequest) => {
    const query = parseQuery(req, querySchema);
    const { page, pageSize, skip, take } = getPagination(query);
    const where = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.targetType ? { targetType: query.targetType } : {}),
    };
    const [rows, total] = await Promise.all([
      prisma.report.findMany({ where, skip, take, orderBy: { createdAt: "desc" }, select }),
      prisma.report.count({ where }),
    ]);
    return paginated(rows, paginatedResult(rows, total, page, pageSize).meta);
  },
  { auth: true, permissions: ["admin:reports"] },
);

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const { status, resolution } = await parseBody(req, resolveSchema);

    const existing = await prisma.report.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw notFound("Report not found");

    const updated = await prisma.report.update({
      where: { id },
      data: {
        status,
        resolution: resolution ?? null,
        resolvedById: status === "IN_REVIEW" ? null : auth!.userId,
        updatedAt: new Date(),
      },
      select,
    });

    if (status !== "IN_REVIEW") {
      await notifyReportOutcome(id, status, resolution ?? null);
    }

    logger.info({ reportId: id, actor: auth!.userId, status }, "Report resolved");
    return ok({ report: updated });
  },
  { auth: true, permissions: ["admin:reports"], rateLimit: { limit: 60, windowSeconds: 60, name: "admin:reports:resolve" } },
);