import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { getPagination, paginatedResult } from "@/server/core/pagination";

const querySchema = paginationQuerySchema.extend({
  status: z.enum(["PENDING", "PROCESSED", "FAILED", "IGNORED"]).optional(),
  provider: z.string().max(64).optional(),
  type: z.string().max(120).optional(),
});

export const GET = withApi(
  async (req: NextRequest) => {
    const query = parseQuery(req, querySchema);
    const { page, pageSize, skip, take } = getPagination(query);

    const where = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.provider ? { provider: query.provider } : {}),
      ...(query.type ? { type: { contains: query.type, mode: "insensitive" as const } } : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.webhookEvent.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: "desc" },
      }),
      prisma.webhookEvent.count({ where }),
    ]);

    const items = rows.map((row) => ({
      id: row.id,
      provider: row.provider,
      eventId: row.eventId,
      type: row.type,
      status: row.status,
      error: row.error,
      createdAt: row.createdAt.toISOString(),
      processedAt: row.processedAt?.toISOString() ?? null,
    }));

    return paginated(items, paginatedResult(items, total, page, pageSize).meta);
  },
  { auth: true, permissions: ["admin:finance"] },
);
