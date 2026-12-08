import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { getPagination, paginatedResult } from "@/server/core/pagination";

const querySchema = paginationQuerySchema.extend({
  type: z.enum(["PURCHASE", "REFUND", "SUBSCRIPTION", "PAYOUT", "FEE", "ADJUSTMENT"]).optional(),
  status: z.enum(["PENDING", "SUCCEEDED", "FAILED"]).optional(),
});

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, querySchema);
    const { page, pageSize, skip, take } = getPagination(query);

    const where = {
      userId: auth!.userId,
      ...(query.type ? { type: query.type } : {}),
      ...(query.status ? { status: query.status } : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.transaction.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: "desc" },
        include: {
          order: { select: { id: true, number: true, product: { select: { title: true } } } },
        },
      }),
      prisma.transaction.count({ where }),
    ]);

    const items = rows.map((row) => ({
      id: row.id,
      type: row.type,
      status: row.status,
      amountCents: row.amountCents,
      currencyCode: row.currencyCode,
      description: row.description,
      createdAt: row.createdAt.toISOString(),
      order: row.order,
    }));

    return paginated(items, paginatedResult(items, total, page, pageSize).meta);
  },
  { auth: true },
);
