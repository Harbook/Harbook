import { prisma } from "@/server/database/prisma";
import { badRequest, notFound, serviceUnavailable } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import { decryptCredentials } from "@/server/payments/credentials.crypto";
import { getAdapter } from "@/server/payments/gateway-registry";
import { getPlatformSettings } from "@/server/payments/settings.service";
import { revokeOrderEntitlements } from "@/server/content/entitlement.service";
import { recordRefund } from "@/server/wallet/ledger.service";

const logger = createLogger("payments:refund");

export interface RefundResult {
  refundId: string;
  amountCents: number;
  status: "succeeded" | "pending" | "failed";
}

/**
 * Resolve the gateway that should process a refund.
 *
 * CHANGE (dynamic-gateways): Now uses the order's own gatewayKey first,
 * then falls back to platform default. No provider is hardcoded.
 */
async function resolveRefundGateway(orderGatewayKey?: string | null) {
  const settings = await getPlatformSettings();

  // Try order's gateway first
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

  // Fallback: any enabled gateway with refund capability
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
 * Process a refund through the configured payment gateway.
 * Revokes entitlements when fully refunded and records a ledger entry.
 */
export async function processRefund(orderId: string, amountCents?: number): Promise<RefundResult> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { product: true },
  });

  if (!order) throw notFound("Order not found");
  if (order.status !== "PAID") throw badRequest(`Cannot refund order in status ${order.status}`);

  if (!order.stripePaymentIntentId) {
    throw badRequest("No provider reference is stored for this order.");
  }

  const refundable = order.amountCents - order.refundAmountCents;
  const amount = amountCents ?? refundable;

  if (amount <= 0 || amount > refundable) {
    throw badRequest("Invalid refund amount.", { field: "amountCents" });
  }

  // Use the order's gateway first
  const gateway = await resolveRefundGateway(order.gatewayKey);
  if (!gateway) {
    throw serviceUnavailable("No payment gateway is available to process this refund.");
  }

  const result = await gateway.adapter.refund(gateway.credentials, {
    providerReference: order.stripePaymentIntentId,
    amountCents: amount,
    reason: "requested_by_customer",
  });

  const settled = result.status === "failed" ? 0 : result.amountCents;
  const fullyRefunded = settled > 0 && order.refundAmountCents + settled >= order.amountCents;

  if (settled > 0) {
    await prisma.order.update({
      where: { id: orderId },
      data: {
        refundAmountCents: order.refundAmountCents + settled,
        refundedAt: new Date(),
        ...(fullyRefunded ? { status: "REFUNDED" } : {}),
      },
    });

    if (fullyRefunded) {
      await revokeOrderEntitlements(orderId);
    }

    await recordRefund(orderId, order.sellerId, settled).catch((error) =>
      logger.warn({ err: error, orderId }, "Failed to record refund in ledger"),
    );
  }

  logger.info(
    {
      orderId,
      gateway: gateway.key,
      refundId: result.refundId,
      amountCents: settled,
      fullyRefunded,
    },
    "Refund processed",
  );

  return { refundId: result.refundId, amountCents: settled, status: result.status };
}
