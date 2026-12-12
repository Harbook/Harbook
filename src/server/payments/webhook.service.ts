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

/**
 * Idempotent event log. Only a unique-constraint collision means "already
 * seen"; any other failure must surface so the provider retries.
 */
async function recordEvent(
  provider: string,
  eventId: string,
  type: string,
  payload: unknown,
): Promise<{ isNew: boolean }> {
  try {
    await prisma.webhookEvent.create({
      data: { provider, eventId, type, payload: payload as never, status: "PENDING" },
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
 * Generic webhook entry point.
 * 1) Look up the gateway by key from the URL (/api/v1/webhooks/<key>).
 * 2) Decrypt its credentials.
 * 3) Let the adapter verify the signature + parse the event.
 * 4) Record the event idempotently.
 * 5) Apply the action (complete order, activate subscription, refund, ...).
 */
export async function handleGatewayWebhook(
  gatewayKey: string,
  ctx: WebhookContext,
): Promise<{ processed: boolean; eventId: string }> {
  const gateway = await prisma.paymentGateway.findUnique({ where: { key: gatewayKey } });
  if (!gateway) throw badRequest(`Unknown gateway: ${gatewayKey}`);
  if (!gateway.credentialsEncrypted) {
    throw badRequest(`Gateway ${gatewayKey} has no credentials`);
  }

  const adapter = getAdapter(gateway.adapter);
  if (!adapter) throw badRequest(`Unknown adapter: ${gateway.adapter}`);

  const credentials = decryptCredentials<Record<string, unknown>>(gateway.credentialsEncrypted);

  // Resolve the signature header the admin configured for this gateway, and
  // hand the adapter its own public config so field/status mappings work
  // without the provider echoing them.
  const signatureHeader =
    typeof credentials.signatureHeader === "string"
      ? credentials.signatureHeader.toLowerCase()
      : null;
  const resolvedSignature = signatureHeader
    ? (ctx.headers[signatureHeader] ?? ctx.signature)
    : ctx.signature;

  const result = await adapter.handleWebhook(credentials, {
    ...ctx,
    signature: resolvedSignature,
    headers: {
      ...ctx.headers,
      "x-public-config": JSON.stringify(gateway.publicConfig ?? {}),
    },
  });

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

  const targetType = order.product.articleId ? "ARTICLE" : "BOOK";
  const targetId = order.product.articleId ?? order.product.bookId;

  await prisma.$transaction([
    prisma.order.update({
      where: { id: order.id },
      data: {
        status: "PAID",
        paidAt: new Date(),
        ...(amountCents !== undefined ? { amountCents } : {}),
        ...(currencyCode ? { currencyCode } : {}),
      },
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
}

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

  const fullyRefunded = refundAmountCents >= order.amountCents;

  await prisma.order.update({
    where: { id: order.id },
    data: {
      refundAmountCents,
      refundedAt: new Date(),
      ...(fullyRefunded ? { status: "REFUNDED" } : {}),
      ...(currencyCode ? { currencyCode } : {}),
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
}
