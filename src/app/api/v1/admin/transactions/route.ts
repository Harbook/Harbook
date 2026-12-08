import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { getPagination, paginatedResult } from "@/server/core/pagination";

const querySchema = paginationQuerySchema.extend({
  type: z.enum(["PURCHASE", "REFUND", "SUBSCRIPTION", "PAYOUT", "FEE", "ADJUSTMENT"]).optional(),
  status: z.enum(["PENDING", "SUCCEEDED", "FAILED"]).optional(),
  userId: z.string().min(1).max(64).optional(),
  orderId: z.string().min(1).max(64).optional(),
});

export const GET = withApi(
  async (req: NextRequest) => {
    const query = parseQuery(req, querySchema);
    const { page, pageSize, skip, take } = getPagination(query);

    const where = {
      ...(query.type ? { type: query.type } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.userId ? { userId: query.userId } : {}),
      ...(query.orderId ? { orderId: query.orderId } : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.transaction.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: "desc" },
        include: {
          user: { select: { id: true, username: true, name: true, email: true } },
          order: {
            select: {
              id: true,
              number: true,
              amountCents: true,
              currencyCode: true,
              product: { select: { title: true } },
            },
          },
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
      stripePaymentIntentId: row.stripePaymentIntentId,
      stripeRefundId: row.stripeRefundId,
      description: row.description,
      createdAt: row.createdAt.toISOString(),
      user: row.user,
      order: row.order,
    }));

    return paginated(items, paginatedResult(items, total, page, pageSize).meta);
  },
  { auth: true, permissions: ["admin:finance"] },
);
