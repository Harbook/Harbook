import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { getPagination, paginatedResult } from "@/server/core/pagination";

const querySchema = paginationQuerySchema.extend({
  status: z.enum(["RECEIVED", "UNDER_REVIEW", "COUNTER_NOTICE", "RESOLVED", "REJECTED"]).optional(),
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