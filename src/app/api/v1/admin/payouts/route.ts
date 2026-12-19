import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { getPagination, buildMeta } from "@/server/core/pagination";
import { getPlatformSettings } from "@/server/payments/settings.service";
import { getAdapter } from "@/server/payments/gateway-registry";

const querySchema = paginationQuerySchema.extend({
  status: z
    .enum(["REQUESTED", "APPROVED", "PROCESSING", "PAID", "REJECTED", "FAILED", "CANCELED"])
    .optional(),
  userId: z.string().min(1).max(64).optional(),
  /** CHANGE (dynamic-gateways): filter the queue by payout provider. */
  gatewayKey: z.string().min(1).max(40).optional(),
});

/**
 * Admin payout queue.
 *
 * Sellers and their payout providers are resolved with explicit lookups rather
 * than relation includes, so this route never depends on a relation field name
 * and always returns the `user` object the admin table renders.
 *
 * CHANGE (dynamic-gateways): the provider shown is the one that will actually
 * pay — the seller's own choice, falling back to the platform default — and it
 * carries readiness/capability flags so finance can see why a payout would
 * need manual settlement. No provider is named in code.
 */
export const GET = withApi(
  async (req: NextRequest) => {
    const query = parseQuery(req, querySchema);
    const { page, pageSize, skip, take } = getPagination(query);
    const settings = await getPlatformSettings();

    const where = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.userId ? { userId: query.userId } : {}),
      ...(query.gatewayKey
        ? { user: { sellerAccount: { payoutGatewayKey: query.gatewayKey } } }
        : {}),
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
            select: {
              userId: true,
              payoutGatewayKey: true,
              connectStatus: true,
              payoutsEnabled: true,
              stripeAccountId: true,
            },
          })
        : Promise.resolve([]),
    ]);

    // Resolve every gateway that could pay: the sellers' choices + the default.
    const gatewayKeys = [
      ...new Set(
        [...accounts.map((a) => a.payoutGatewayKey), settings.defaultGatewayKey].filter(
          (k): k is string => Boolean(k),
        ),
      ),
    ];
    const gateways = gatewayKeys.length
      ? await prisma.paymentGateway.findMany({
          where: { key: { in: gatewayKeys } },
          select: {
            key: true,
            name: true,
            logoUrl: true,
            mode: true,
            adapter: true,
            isEnabled: true,
            supportsPayouts: true,
            credentialsEncrypted: true,
          },
        })
      : [];

    const userMap = new Map(users.map((user) => [user.id, user]));
    const accountMap = new Map(accounts.map((account) => [account.userId, account]));
    const gatewayMap = new Map(gateways.map((gateway) => [gateway.key, gateway]));

    const presentGateway = (key: string | null | undefined) => {
      if (!key) return null;
      const gateway = gatewayMap.get(key);
      if (!gateway) return null;
      const adapter = getAdapter(gateway.adapter);
      return {
        key: gateway.key,
        name: gateway.name,
        logoUrl: gateway.logoUrl,
        mode: gateway.mode,
        adapter: gateway.adapter,
        isEnabled: gateway.isEnabled,
        isReady: gateway.credentialsEncrypted !== null,
        /** True when the transfer can be automated end-to-end. */
        canAutomate: Boolean(
          gateway.isEnabled &&
          gateway.supportsPayouts &&
          gateway.credentialsEncrypted &&
          adapter?.createPayout,
        ),
      };
    };

    const items = rows.map((row) => {
      const account = accountMap.get(row.userId);
      const sellerKey = account?.payoutGatewayKey ?? null;
      const effectiveKey = sellerKey ?? settings.defaultGatewayKey ?? null;
      const provider = presentGateway(effectiveKey);

      return {
        id: row.id,
        walletId: row.walletId,
        userId: row.userId,
        amountCents: row.amountCents,
        currencyCode: row.currencyCode,
        status: row.status,
        // Legacy name kept; `providerReference` is the generic alias.
        transferId: row.stripeTransferId,
        providerReference: row.stripeTransferId,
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
        provider,
        /** Why this provider is shown — useful when debugging a stuck payout. */
        providerSource: sellerKey
          ? ("seller" as const)
          : provider
            ? ("platform" as const)
            : ("none" as const),
        connectStatus: account?.connectStatus ?? "NOT_CONNECTED",
        payoutsEnabled: account?.payoutsEnabled ?? false,
        hasPayoutAccount: Boolean(account?.stripeAccountId),
      };
    });

    return paginated(items, buildMeta(total, page, pageSize));
  },
  { auth: true, permissions: ["admin:finance"] },
);
