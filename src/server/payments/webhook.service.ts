import { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { decryptCredentials } from "@/server/payments/credentials.crypto";
import { getAdapter } from "@/server/payments/gateway-registry";
import { createLogger } from "@/server/core/logger";
import { badRequest } from "@/server/core/errors";
import {
  activateSubscriptionFromPayment,
  cancelSubscriptionFromProvider,
} from "@/server/subscriptions/subscription.service";
import type { WebhookContext } from "./adapters/types";

const logger = createLogger("webhook-service");

/** Normalises a Json column into a string list without trusting its shape. */
function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

/**
 * Idempotent event log. Only a unique-constraint collision means "already
 * seen"; any other failure must surface so the provider retries.
 *
 * CHANGE (gateway-console): `status` lets ignored deliveries be recorded too,
 * so the admin webhooks table shows what arrived and why it was skipped.
 */
async function recordEvent(
  provider: string,
  eventId: string,
  type: string,
  payload: unknown,
  status: "PENDING" | "IGNORED" = "PENDING",
): Promise<{ isNew: boolean }> {
  try {
    await prisma.webhookEvent.create({
      data: { provider, eventId, type, payload: payload as never, status },
    });
    return { isNew: true };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { isNew: false };
    }
    throw error;
  }
}

/**
 * Generic webhook entry point — fully driven by the PaymentGateway row.
 *
 * 1) Look up the gateway by key from the URL (/api/v1/webhooks/<key>).
 * 2) Honour the admin's intake toggle.
 * 3) Decrypt its credentials and resolve its own signature header.
 * 4) Let the adapter verify the signature + parse the event.
 * 5) Honour the admin's event subscription list.
 * 6) Record the event idempotently.
 * 7) Apply the action (complete order, activate subscription, refund, ...).
 *
 * No provider is ever selected by name: whatever the admin configured in the
 * dashboard is what runs.
 */
export async function handleGatewayWebhook(
  gatewayKey: string,
  ctx: WebhookContext,
): Promise<{ processed: boolean; eventId: string }> {
  const gateway = await prisma.paymentGateway.findUnique({ where: { key: gatewayKey } });
  if (!gateway) throw badRequest(`Unknown gateway: ${gatewayKey}`);

  // CHANGE (gateway-console): admins can pause intake without deleting keys.
  // Answer 200 so the provider stops retrying a delivery we intentionally skip.
  if (!gateway.webhookEnabled) {
    logger.info({ gatewayKey }, "Webhook ignored: intake disabled for this gateway");
    return { processed: false, eventId: "intake-disabled" };
  }

  if (!gateway.credentialsEncrypted) {
    throw badRequest(`Gateway ${gatewayKey} has no credentials`);
  }

  const adapter = getAdapter(gateway.adapter);
  if (!adapter) throw badRequest(`Unknown adapter: ${gateway.adapter}`);

  const credentials = decryptCredentials<Record<string, unknown>>(gateway.credentialsEncrypted);

  // CHANGE (dynamic-gateways): resolve the signature without knowing any
  // provider's header names.
  //   1. the header the admin configured on this gateway wins,
  //   2. otherwise fall back to any header that looks like a signature,
  //   3. finally the value the route already extracted.
  // Sorted so the choice is deterministic when a provider sends several.
  const signatureHeader =
    typeof credentials.signatureHeader === "string"
      ? credentials.signatureHeader.toLowerCase()
      : null;

  const configured = signatureHeader ? (ctx.headers[signatureHeader] ?? null) : null;
  const discovered =
    configured ??
    Object.keys(ctx.headers)
      .filter((name) => /signature|hmac/.test(name))
      .sort()
      .map((name) => ctx.headers[name])
      .find((value): value is string => typeof value === "string" && value.length > 0) ??
    null;

  const resolvedSignature = discovered ?? ctx.signature;

  const result = await adapter.handleWebhook(credentials, {
    ...ctx,
    signature: resolvedSignature,
    headers: {
      ...ctx.headers,
      "x-public-config": JSON.stringify(gateway.publicConfig ?? {}),
    },
  });

  // CHANGE (gateway-console): an explicit subscription list acts as a filter.
  // An empty list means "accept everything the adapter understands".
  const subscribed = asStringArray(gateway.webhookEvents);
  if (subscribed.length > 0 && !subscribed.includes(result.type)) {
    await recordEvent(gatewayKey, result.eventId, result.type, ctx.rawBody, "IGNORED");
    logger.info({ gatewayKey, type: result.type }, "Webhook ignored: event not subscribed");
    return { processed: false, eventId: result.eventId };
  }

  const recorded = await recordEvent(gatewayKey, result.eventId, result.type, ctx.rawBody);
  if (!recorded.isNew) {
    logger.debug(
      { eventId: result.eventId, type: result.type },
      "Duplicate webhook delivery ignored",
    );
    return { processed: false, eventId: result.eventId };
  }

  try {
    const action = result.action;

    if (action?.kind === "payment_succeeded" && action.orderId) {
      await completeCheckoutFromWebhook(action.orderId, action.amountCents, action.currencyCode);
    } else if (action?.kind === "payment_failed" && action.orderId) {
      await prisma.order.updateMany({
        where: { id: action.orderId, status: "PENDING" },
        data: { status: "FAILED" },
      });
    } else if (action?.kind === "refunded" && action.orderId) {
      await applyRefundFromWebhook(
        action.orderId,
        action.refundAmountCents ?? 0,
        action.currencyCode,
      );
    } else if (action?.kind === "subscription_active") {
      // This branch is what turns a successful payment into an active plan.
      await activateSubscriptionFromPayment({
        subscriptionId: action.subscriptionId ?? null,
        providerSubscriptionId: action.providerSubscriptionId ?? null,
        providerReference: action.providerReference ?? result.eventId,
        periodEnd: action.periodEnd ? new Date(action.periodEnd) : null,
        cancelAtPeriodEnd: action.cancelAtPeriodEnd,
        amountCents: action.amountCents,
        currencyCode: action.currencyCode,
      });
    } else if (action?.kind === "subscription_canceled") {
      await cancelSubscriptionFromProvider({
        subscriptionId: action.subscriptionId ?? null,
        providerSubscriptionId: action.providerSubscriptionId ?? null,
      });
    }

    await prisma.webhookEvent.update({
      where: { provider_eventId: { provider: gatewayKey, eventId: result.eventId } },
      data: { status: "PROCESSED", processedAt: new Date() },
    });
    return { processed: true, eventId: result.eventId };
  } catch (error) {
    logger.error(
      { err: error, eventId: result.eventId, type: result.type },
      "Webhook processing failed",
    );
    await prisma.webhookEvent.update({
      where: { provider_eventId: { provider: gatewayKey, eventId: result.eventId } },
      data: {
        status: "FAILED",
        processedAt: new Date(),
        error: error instanceof Error ? error.message.slice(0, 1000) : String(error),
      },
    });
    throw error;
  }
}

/**
 * CHANGE (money-safety): the stored order total is authoritative.
 *
 * The previous version overwrote `amountCents` / `currencyCode` with whatever
 * the webhook payload reported. Because field mappings are admin-configured,
 * a wrong mapping (or a provider reporting major units) silently mutated the
 * order and broke the fee/seller-net snapshots. We now verify and log a
 * mismatch instead of rewriting financial history.
 */
async function completeCheckoutFromWebhook(
  orderId: string,
  amountCents?: number,
  currencyCode?: string,
): Promise<void> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { product: true },
  });
  if (!order || order.status !== "PENDING") return;

  if (amountCents !== undefined && amountCents !== order.amountCents) {
    logger.warn(
      { orderId, expected: order.amountCents, received: amountCents, gateway: order.gatewayKey },
      "Webhook amount differs from the order total; keeping the stored total",
    );
  }
  if (currencyCode && currencyCode.toUpperCase() !== order.currencyCode.toUpperCase()) {
    logger.warn(
      { orderId, expected: order.currencyCode, received: currencyCode },
      "Webhook currency differs from the order currency; keeping the stored currency",
    );
  }

  const targetType = order.product.articleId ? "ARTICLE" : "BOOK";
  const targetId = order.product.articleId ?? order.product.bookId;

  await prisma.$transaction([
    prisma.order.update({
      where: { id: order.id },
      data: { status: "PAID", paidAt: new Date() },
    }),
    ...(targetId
      ? [
          prisma.entitlement.upsert({
            where: { userId_targetType_targetId: { userId: order.buyerId, targetType, targetId } },
            update: {
              source: "PURCHASE",
              orderId: order.id,
              grantedAt: new Date(),
              revokedAt: null,
            },
            create: {
              userId: order.buyerId,
              targetType,
              targetId,
              source: "PURCHASE",
              orderId: order.id,
            },
          }),
        ]
      : []),
    prisma.product.update({
      where: { id: order.productId },
      data: { salesCount: { increment: 1 } },
    }),
  ]);

  logger.info({ orderId, gateway: order.gatewayKey }, "Order settled via webhook");
}

/**
 * CHANGE (money-safety): refunds are monotonic and capped.
 *
 * Some providers report the cumulative refunded total, others report a single
 * event. Taking `max(existing, incoming)` and capping at the order total works
 * for both without ever decreasing the recorded refund.
 */
async function applyRefundFromWebhook(
  orderId: string,
  refundAmountCents: number,
  currencyCode?: string,
): Promise<void> {
  if (refundAmountCents <= 0) return;
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { product: true },
  });
  if (!order) return;

  if (currencyCode && currencyCode.toUpperCase() !== order.currencyCode.toUpperCase()) {
    logger.warn(
      { orderId, expected: order.currencyCode, received: currencyCode },
      "Refund currency mismatch",
    );
  }

  const totalRefunded = Math.min(
    order.amountCents,
    Math.max(order.refundAmountCents, refundAmountCents),
  );
  if (totalRefunded <= order.refundAmountCents) return;

  const fullyRefunded = totalRefunded >= order.amountCents;

  await prisma.order.update({
    where: { id: order.id },
    data: {
      refundAmountCents: totalRefunded,
      refundedAt: new Date(),
      ...(fullyRefunded ? { status: "REFUNDED" } : {}),
    },
  });

  if (fullyRefunded) {
    const targetId = order.product.articleId ?? order.product.bookId;
    const targetType = order.product.articleId ? "ARTICLE" : "BOOK";
    if (targetId) {
      await prisma.entitlement.updateMany({
        where: { userId: order.buyerId, targetType, targetId, orderId: order.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
  }

  logger.info({ orderId, totalRefunded, fullyRefunded }, "Refund applied from webhook");
}
