import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { getPagination, paginatedResult } from "@/server/core/pagination";

const querySchema = paginationQuerySchema.extend({
  status: z
    .enum(["TRIALING", "ACTIVE", "PAST_DUE", "UNPAID", "CANCELED", "INCOMPLETE"])
    .optional(),
  userId: z.string().min(1).max(64).optional(),
  planId: z.string().min(1).max(64).optional(),
  interval: z.enum(["MONTH", "YEAR"]).optional(),
});

export const GET = withApi(
  async (req: NextRequest) => {
    const query = parseQuery(req, querySchema);
    const { page, pageSize, skip, take } = getPagination(query);

    const where = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.userId ? { userId: query.userId } : {}),
      ...(query.planId ? { planId: query.planId } : {}),
      ...(query.interval ? { interval: query.interval } : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.subscription.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: "desc" },
        include: {
          user: { select: { id: true, username: true, name: true, email: true, avatarUrl: true } },
          plan: { select: { id: true, key: true, name: true } },
        },
      }),
      prisma.subscription.count({ where }),
    ]);

    const items = rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      planId: row.planId,
      planKey: row.plan.key,
      planName: row.plan.name,
      status: row.status,
      interval: row.interval,
      currencyCode: row.currencyCode,
      currentPeriodStart: row.currentPeriodStart?.toISOString() ?? null,
      currentPeriodEnd: row.currentPeriodEnd?.toISOString() ?? null,
      cancelAtPeriodEnd: row.cancelAtPeriodEnd,
      canceledAt: row.canceledAt?.toISOString() ?? null,
      trialEndsAt: row.trialEndsAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      user: row.user,
    }));

    return paginated(items, paginatedResult(items, total, page, pageSize).meta);
  },
  { auth: true, permissions: ["admin:finance"] },
);