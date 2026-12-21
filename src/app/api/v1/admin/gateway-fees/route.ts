import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseQuery, z } from "@/server/core/validation";

const querySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).default(30),
});

/**
 * Provider cost reporting.
 *
 * Groups settled orders by gateway and currency so finance can compare what
 * each provider costs against the platform commission. Orders created before
 * gateway tracking are grouped under "unattributed" instead of being dropped.
 */
export const GET = withApi(
  async (req: NextRequest) => {
    const { days } = parseQuery(req, querySchema);
    const since = new Date(Date.now() - days * 86_400_000);

    const grouped = await prisma.order.groupBy({
      by: ["gatewayKey", "currencyCode"],
      where: { status: { in: ["PAID", "REFUNDED"] }, paidAt: { gte: since } },
      _sum: {
        amountCents: true,
        gatewayFeeCents: true,
        platformFeeCents: true,
        sellerNetCents: true,
        refundAmountCents: true,
      },
      _count: { _all: true },
    });

    const keys = [
      ...new Set(grouped.map((row) => row.gatewayKey).filter((key): key is string => Boolean(key))),
    ];
    const gateways = keys.length
      ? await prisma.paymentGateway.findMany({
          where: { key: { in: keys } },
          select: { key: true, name: true, logoUrl: true, mode: true, isEnabled: true },
        })
      : [];
    const gatewayMap = new Map(gateways.map((gateway) => [gateway.key, gateway]));

    const rows = grouped.map((row) => {
      const gateway = row.gatewayKey ? (gatewayMap.get(row.gatewayKey) ?? null) : null;
      const gross = row._sum.amountCents ?? 0;
      const providerCost = row._sum.gatewayFeeCents ?? 0;
      const commission = row._sum.platformFeeCents ?? 0;

      return {
        gatewayKey: row.gatewayKey,
        gatewayName: gateway?.name ?? null,
        logoUrl: gateway?.logoUrl ?? null,
        mode: gateway?.mode ?? null,
        isEnabled: gateway?.isEnabled ?? false,
        currencyCode: row.currencyCode,
        orders: row._count._all,
        grossCents: gross,
        gatewayFeeCents: providerCost,
        platformFeeCents: commission,
        sellerNetCents: row._sum.sellerNetCents ?? 0,
        refundedCents: row._sum.refundAmountCents ?? 0,
        /** Commission left after paying the provider. */
        netMarginCents: commission - providerCost,
        /** Provider cost as a share of volume, in basis points. */
        effectiveBps: gross > 0 ? Math.round((providerCost / gross) * 10_000) : 0,
      };
    });

    rows.sort((a, b) => b.gatewayFeeCents - a.gatewayFeeCents);

    return ok({ days, since: since.toISOString(), rows });
  },
  { auth: true, permissions: ["admin:finance"] },
);
