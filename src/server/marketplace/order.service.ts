import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { badRequest, forbidden, notFound, serviceUnavailable } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { hasPermission } from "@/config/permissions";
import {
  marketplaceRepository,
  type OrderRecord,
} from "@/server/marketplace/marketplace.repository";
import { revokeOrderEntitlements } from "@/server/content/entitlement.service";
import { getPlatformSettings } from "@/server/payments/settings.service";
import { decryptCredentials } from "@/server/payments/credentials.crypto";
import { getAdapter } from "@/server/payments/gateway-registry";
import { createLogger } from "@/server/core/logger";
import type { Paginated, PaginationQuery } from "@/types/api.types";

const logger = createLogger("marketplace:orders");

export interface OrderCard {
  id: string;
  number: string;
  status: string;
  amountCents: number;
  platformFeeCents: number;
  sellerNetCents: number;
  currencyCode: string;
  refundAmountCents: number;
  paidAt: string | null;
  refundedAt: string | null;
  createdAt: string;
  buyer: {
    id: string;
    username: string;
    name: string | null;
    avatarUrl: string | null;
    email: string;
  };
  seller: {
    id: string;
    username: string;
    name: string | null;
    avatarUrl: string | null;
    email: string;
  };
  product: { id: string; title: string; slug: string };
}

function mapOrder(record: OrderRecord): OrderCard {
  return {
    id: record.id,
    number: record.number,
    status: record.status,
    amountCents: record.amountCents,
    platformFeeCents: record.platformFeeCents,
    sellerNetCents: record.sellerNetCents,
    currencyCode: record.currencyCode,
    refundAmountCents: record.refundAmountCents,
    paidAt: record.paidAt?.toISOString() ?? null,
    refundedAt: record.refundedAt?.toISOString() ?? null,
    createdAt: record.createdAt.toISOString(),
    buyer: record.buyer,
    seller: record.seller,
    product: record.product,
  };
}

export async function listOrders(
  query: PaginationQuery & {
    role?: "buyer" | "seller";
    status?: "PENDING" | "PAID" | "FAILED" | "CANCELED" | "REFUNDED";
  },
  viewer: { userId: string; permissions: string[] },
): Promise<Paginated<OrderCard>> {
  const { page, pageSize, skip, take } = getPagination(query);
  const isAdmin = hasPermission(viewer.permissions, "admin:marketplace");
  const role = query.role ?? "buyer";

  const where: Prisma.OrderWhereInput = {
    ...(isAdmin
      ? {}
      : role === "seller"
        ? { sellerId: viewer.userId }
        : { buyerId: viewer.userId }),
    ...(query.status ? { status: query.status } : {}),
  };

  const [rows, total] = await Promise.all([
    marketplaceRepository.findOrders(where, skip, take, { createdAt: "desc" }),
    marketplaceRepository.countOrders(where),
  ]);

  return paginatedResult(rows.map(mapOrder), total, page, pageSize);
}

export async function getOrder(
  id: string,
  viewer: { userId: string; permissions: string[] },
): Promise<OrderCard> {
  const order = await marketplaceRepository.findOrderById(id);
  if (!order) throw notFound("Order not found");

  const isAdmin = hasPermission(viewer.permissions, "admin:marketplace");
  if (!isAdmin && order.buyerId !== viewer.userId && order.sellerId !== viewer.userId) {
    throw forbidden();
  }
  return mapOrder(order);
}

/**
 * Resolve the gateway that should process a refund for this order.
 *
 * Preference order: the order's own gateway → platform default → any enabled
 * payment-capable gateway. The adapter is never hardcoded — whatever the admin
 * configured in the dashboard is what runs.
 */
async function resolveRefundGateway(orderGatewayKey?: string | null) {
  const settings = await getPlatformSettings();

  const gatewayKeys = [orderGatewayKey, settings.defaultGatewayKey].filter(
    (key): key is string => typeof key === "string" && key.length > 0,
  );

  for (const key of gatewayKeys) {
    const gateway = await prisma.paymentGateway.findUnique({ where: { key } });
    if (!gateway?.isEnabled || !gateway.credentialsEncrypted) continue;

    const adapter = getAdapter(gateway.adapter);
    if (!adapter?.refund) continue;

    return {
      key: gateway.key,
      adapter,
      credentials: decryptCredentials<Record<string, unknown>>(gateway.credentialsEncrypted),
    };
  }

  const candidates = await prisma.paymentGateway.findMany({
    where: { isEnabled: true, supportsPayments: true, credentialsEncrypted: { not: null } },
    orderBy: { sortOrder: "asc" },
  });

  for (const gateway of candidates) {
    const adapter = getAdapter(gateway.adapter);
    if (!adapter?.refund || !gateway.credentialsEncrypted) continue;

    return {
      key: gateway.key,
      adapter,
      credentials: decryptCredentials<Record<string, unknown>>(gateway.credentialsEncrypted),
    };
  }

  return null;
}

/**
 * Refund a paid order.
 * - Buyer (within refund window) OR admin can trigger.
 * - Uses the order's own gateway first, then the platform default.
 * - Manual gateways: admin marks the order refunded via admin panel instead.
 */
export async function refundOrder(
  id: string,
  viewer: { userId: string; permissions: string[] },
  amountCents?: number,
): Promise<OrderCard> {
  const order = await marketplaceRepository.findOrderById(id);
  if (!order) throw notFound("Order not found");
  if (order.status !== "PAID") throw badRequest(`Cannot refund order in status ${order.status}`);

  const isAdmin = hasPermission(viewer.permissions, "admin:marketplace");
  const isBuyer = order.buyerId === viewer.userId;
  if (!isAdmin && !isBuyer) throw forbidden();

  if (isBuyer && !isAdmin) {
    if (!order.paidAt) throw badRequest("Order was not paid");
    const settings = await getPlatformSettings();
    const windowEnd = new Date(order.paidAt.getTime() + settings.refundWindowDays * 86_400_000);
    if (windowEnd.getTime() < Date.now()) {
      throw badRequest("Refund window has expired. Contact support.");
    }
  }

  const refundable = order.amountCents - order.refundAmountCents;
  const amount = amountCents ?? refundable;
  if (amount <= 0 || amount > refundable) {
    throw badRequest("Invalid refund amount", { field: "amountCents" });
  }

  if (!order.stripePaymentIntentId) {
    throw badRequest(
      "This order has no associated payment to refund programmatically. An admin can mark it refunded manually.",
    );
  }

  const gateway = await resolveRefundGateway(order.gatewayKey);
  if (!gateway) {
    throw serviceUnavailable("No payment gateway is available to process this refund.");
  }

  const refund = await gateway.adapter.refund!(gateway.credentials, {
    providerReference: order.stripePaymentIntentId,
    amountCents: amount,
    reason: "requested_by_customer",
  });

  const fullyRefunded = order.refundAmountCents + refund.amountCents >= order.amountCents;
  const updated = await marketplaceRepository.updateOrder(id, {
    refundAmountCents: order.refundAmountCents + refund.amountCents,
    refundedAt: new Date(),
    ...(fullyRefunded ? { status: "REFUNDED" } : {}),
  });

  if (fullyRefunded) {
    await revokeOrderEntitlements(id);
  }

  logger.info(
    {
      orderId: id,
      gateway: gateway.key,
      refundId: refund.refundId,
      amountCents: refund.amountCents,
      fullyRefunded,
    },
    "Order refunded",
  );
  return mapOrder(updated);
}

export async function listAllOrders(
  query: PaginationQuery & { status?: "PENDING" | "PAID" | "FAILED" | "CANCELED" | "REFUNDED" },
): Promise<Paginated<OrderCard>> {
  const { page, pageSize, skip, take } = getPagination(query);
  const where: Prisma.OrderWhereInput = query.status ? { status: query.status } : {};

  const [rows, total] = await Promise.all([
    marketplaceRepository.findOrders(where, skip, take, { createdAt: "desc" }),
    marketplaceRepository.countOrders(where),
  ]);

  return paginatedResult(rows.map(mapOrder), total, page, pageSize);
}
