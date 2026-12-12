import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { getPagination, paginatedResult } from "@/server/core/pagination";

const querySchema = paginationQuerySchema.extend({
  status: z.enum(["OPEN", "IN_REVIEW", "RESOLVED", "DISMISSED"]).optional(),
  targetType: z
    .enum(["ARTICLE", "BOOK", "CHAPTER", "POST", "COMMENT", "USER", "PRODUCT", "DRAFT"])
    .optional(),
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
