import { prisma } from "@/server/database/prisma";
import { badRequest, notFound, serviceUnavailable } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import { decryptCredentials } from "@/server/payments/credentials.crypto";
import { getAdapter } from "@/server/payments/gateway-registry";
import { revokeOrderEntitlements } from "@/server/content/entitlement.service";
import { recordRefund } from "@/server/wallet/ledger.service";
import type { StripeCredentials } from "@/server/payments/adapters/stripe.adapter";

const logger = createLogger("payments:refund");

export interface RefundResult {
  refundId: string;
  amountCents: number;
  status: "succeeded" | "pending" | "failed";
}

async function findStripeGateway() {
  const gateway = await prisma.paymentGateway.findFirst({
    where: {
      adapter: "stripe",
      isEnabled: true,
      supportsPayments: true,
      credentialsEncrypted: { not: null },
    },
    orderBy: { sortOrder: "asc" },
  });
  if (!gateway?.credentialsEncrypted) return null;
  const adapter = getAdapter("stripe");
  if (!adapter) return null;
  return {
    adapter,
    credentials: decryptCredentials<StripeCredentials>(gateway.credentialsEncrypted),
  };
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
    throw badRequest("No payment intent associated with this order.");
  }

  const refundable = order.amountCents - order.refundAmountCents;
  const amount = amountCents ?? refundable;
  if (amount <= 0 || amount > refundable) {
    throw badRequest("Invalid refund amount.", { field: "amountCents" });
  }

  const stripe = await findStripeGateway();
  if (!stripe) throw serviceUnavailable("No payment gateway available to process this refund.");

  const result = await stripe.adapter.refund(stripe.credentials, {
    providerReference: order.stripePaymentIntentId,
    amountCents: amount,
    reason: "requested_by_customer",
  });

  const fullyRefunded = order.refundAmountCents + result.amountCents >= order.amountCents;

  await prisma.order.update({
    where: { id: orderId },
    data: {
      refundAmountCents: order.refundAmountCents + result.amountCents,
      refundedAt: new Date(),
      ...(fullyRefunded ? { status: "REFUNDED" } : {}),
    },
  });

  if (fullyRefunded) {
    await revokeOrderEntitlements(orderId);
  }

  // Record the refund in the seller's wallet ledger so their balance adjusts.
  await recordRefund(orderId, order.sellerId, amount).catch((error) =>
    logger.warn({ err: error, orderId }, "Failed to record refund in ledger"),
  );

  logger.info(
    { orderId, refundId: result.refundId, amountCents: result.amountCents, fullyRefunded },
    "Refund processed",
  );
  return result;
}
