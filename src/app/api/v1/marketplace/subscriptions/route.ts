import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery } from "@/server/core/validation";
import { getPagination, paginatedResult } from "@/server/core/pagination";

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, paginationQuerySchema);
    const { page, pageSize, skip, take } = getPagination(query);

    const where = { userId: auth!.userId };

    const [rows, total] = await Promise.all([
      prisma.subscription.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: "desc" },
        include: {
          plan: { select: { key: true, name: true } },
        },
      }),
      prisma.subscription.count({ where }),
    ]);

    const items = rows.map((row) => ({
      id: row.id,
      status: row.status,
      interval: row.interval,
      currencyCode: row.currencyCode,
      currentPeriodStart: row.currentPeriodStart?.toISOString() ?? null,
      currentPeriodEnd: row.currentPeriodEnd?.toISOString() ?? null,
      cancelAtPeriodEnd: row.cancelAtPeriodEnd,
      canceledAt: row.canceledAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      plan: row.plan,
    }));

    return paginated(items, paginatedResult(items, total, page, pageSize).meta);
  },
  { auth: true },
);
