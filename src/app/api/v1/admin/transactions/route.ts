import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { getPagination, buildMeta } from "@/server/core/pagination";

const querySchema = paginationQuerySchema.extend({
  type: z.enum(["PURCHASE", "REFUND", "SUBSCRIPTION", "PAYOUT", "FEE", "ADJUSTMENT"]).optional(),
  status: z.enum(["PENDING", "SUCCEEDED", "FAILED"]).optional(),
  userId: z.string().min(1).max(64).optional(),
  orderId: z.string().min(1).max(64).optional(),
  /** CHANGE (dynamic-gateways): filter by the provider that owns the order. */
  gatewayKey: z.string().min(1).max(40).optional(),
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
      ...(query.gatewayKey ? { order: { gatewayKey: query.gatewayKey } } : {}),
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
              // CHANGE (dynamic-gateways): the order records which gateway ran it.
              gatewayKey: true,
              gatewayFeeCents: true,
              product: { select: { title: true } },
            },
          },
        },
      }),
      prisma.transaction.count({ where }),
    ]);

    // Resolve provider presentation for every gateway referenced on this page.
    const keys = [
      ...new Set(rows.map((row) => row.order?.gatewayKey).filter((k): k is string => Boolean(k))),
    ];
    const gateways = keys.length
      ? await prisma.paymentGateway.findMany({
          where: { key: { in: keys } },
          select: {
            key: true,
            name: true,
            logoUrl: true,
            mode: true,
            adapter: true,
            isEnabled: true,
          },
        })
      : [];
    const gatewayMap = new Map(gateways.map((gateway) => [gateway.key, gateway]));

    const items = rows.map((row) => {
      const gateway = row.order?.gatewayKey ? (gatewayMap.get(row.order.gatewayKey) ?? null) : null;
      return {
        id: row.id,
        type: row.type,
        status: row.status,
        amountCents: row.amountCents,
        currencyCode: row.currencyCode,
        // Legacy names kept so existing tables keep rendering.
        stripePaymentIntentId: row.stripePaymentIntentId,
        stripeRefundId: row.stripeRefundId,
        // CHANGE (dynamic-gateways): provider-agnostic aliases.
        providerReference: row.stripePaymentIntentId,
        providerRefundReference: row.stripeRefundId,
        description: row.description,
        createdAt: row.createdAt.toISOString(),
        user: row.user,
        order: row.order,
        gatewayKey: row.order?.gatewayKey ?? null,
        gateway: gateway
          ? {
              key: gateway.key,
              name: gateway.name,
              logoUrl: gateway.logoUrl,
              mode: gateway.mode,
              adapter: gateway.adapter,
              isEnabled: gateway.isEnabled,
            }
          : null,
      };
    });

    // CHANGE: buildMeta instead of building a throwaway paginated result.
    return paginated(items, buildMeta(total, page, pageSize));
  },
  { auth: true, permissions: ["admin:finance"] },
);
