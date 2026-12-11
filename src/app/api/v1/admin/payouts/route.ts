import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { getPagination, buildMeta } from "@/server/core/pagination";

const querySchema = paginationQuerySchema.extend({
  status: z
    .enum(["REQUESTED", "APPROVED", "PROCESSING", "PAID", "REJECTED", "FAILED", "CANCELED"])
    .optional(),
  userId: z.string().min(1).max(64).optional(),
});

/**
 * Admin payout queue.
 *
 * Sellers and their payout providers are resolved with explicit lookups rather
 * than relation includes, so this route never depends on a relation field name
 * and always returns the `user` object the admin table renders.
 */
export const GET = withApi(
  async (req: NextRequest) => {
    const query = parseQuery(req, querySchema);
    const { page, pageSize, skip, take } = getPagination(query);

    const where = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.userId ? { userId: query.userId } : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.payout.findMany({ where, skip, take, orderBy: { requestedAt: "desc" } }),
      prisma.payout.count({ where }),
    ]);

    const userIds = [...new Set(rows.map((row) => row.userId))];

    const [users, accounts] = await Promise.all([
      userIds.length
        ? prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, username: true, name: true, avatarUrl: true, email: true },
          })
        : Promise.resolve([]),
      userIds.length
        ? prisma.sellerAccount.findMany({
            where: { userId: { in: userIds } },
            select: { userId: true, payoutGatewayKey: true, connectStatus: true },
          })
        : Promise.resolve([]),
    ]);

    const gatewayKeys = [
      ...new Set(accounts.map((a) => a.payoutGatewayKey).filter((k): k is string => Boolean(k))),
    ];
    const gateways = gatewayKeys.length
      ? await prisma.paymentGateway.findMany({
          where: { key: { in: gatewayKeys } },
          select: { key: true, name: true, logoUrl: true, mode: true },
        })
      : [];

    const userMap = new Map(users.map((user) => [user.id, user]));
    const accountMap = new Map(accounts.map((account) => [account.userId, account]));
    const gatewayMap = new Map(gateways.map((gateway) => [gateway.key, gateway]));

    const items = rows.map((row) => {
      const account = accountMap.get(row.userId);
      const gateway = account?.payoutGatewayKey
        ? (gatewayMap.get(account.payoutGatewayKey) ?? null)
        : null;

      return {
        id: row.id,
        walletId: row.walletId,
        userId: row.userId,
        amountCents: row.amountCents,
        currencyCode: row.currencyCode,
        status: row.status,
        transferId: row.stripeTransferId,
        failureReason: row.failureReason,
        adminNote: row.adminNote,
        requestedAt: row.requestedAt.toISOString(),
        processedAt: row.processedAt?.toISOString() ?? null,
        // Always present: the admin table renders this unconditionally.
        user: userMap.get(row.userId) ?? {
          id: row.userId,
          username: "unknown",
          name: null,
          avatarUrl: null,
          email: "",
        },
        provider: gateway
          ? { key: gateway.key, name: gateway.name, logoUrl: gateway.logoUrl, mode: gateway.mode }
          : null,
        connectStatus: account?.connectStatus ?? "NOT_CONNECTED",
      };
    });

    return paginated(items, buildMeta(total, page, pageSize));
  },
  { auth: true, permissions: ["admin:finance"] },
);
