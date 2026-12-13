import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { getPagination, paginatedResult } from "@/server/core/pagination";

const querySchema = paginationQuerySchema.extend({
  status: z
    .enum(["REQUESTED", "APPROVED", "PROCESSING", "PAID", "REJECTED", "FAILED", "CANCELED"])
    .optional(),
  mine: z.coerce.boolean().optional(),
});

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, querySchema);
    const { page, pageSize, skip, take } = getPagination(query);

    const isAdmin = auth?.permissions.includes("admin:finance") === true;
    const where = {
      ...(query.mine && !isAdmin ? { userId: auth!.userId } : {}),
      ...(query.status ? { status: query.status } : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.payout.findMany({
        where,
        skip,
        take,
        orderBy: { requestedAt: "desc" },
      }),
      prisma.payout.count({ where }),
    ]);

    const items = rows.map((row) => ({
      id: row.id,
      walletId: row.walletId,
      userId: row.userId,
      amountCents: row.amountCents,
      currencyCode: row.currencyCode,
      status: row.status,
      stripeTransferId: row.stripeTransferId,
      failureReason: row.failureReason,
      adminNote: row.adminNote,
      reviewedById: row.reviewedById,
      requestedAt: row.requestedAt.toISOString(),
      processedAt: row.processedAt?.toISOString() ?? null,
    }));

    return paginated(items, paginatedResult(items, total, page, pageSize).meta);
  },
  { auth: true },
);
