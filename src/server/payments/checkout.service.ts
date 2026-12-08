import { customAlphabet } from "nanoid";
import Stripe from "stripe";
import { prisma } from "@/server/database/prisma";
import { badRequest, forbidden, notFound, paymentRequired } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import { contentRepository } from "@/server/content/content.repository";
import { getPlatformSettings } from "@/server/payments/settings.service";
import { resolveActiveGateway } from "@/server/payments/gateway.service";
import { decryptCredentials } from "@/server/payments/credentials.crypto";
import { calcPlatformFee, calcSellerNet } from "@/config/pricing";
import { absoluteUrl } from "@/lib/utils";
import type { CheckoutRequest } from "@/server/payments/adapters/types";
import type { StripeCredentials } from "@/server/payments/adapters/stripe.adapter";

const logger = createLogger("checkout-service");
const orderNumber = customAlphabet("0123456789", 8);

export interface InitiateCheckoutInput {
  targetType: "ARTICLE" | "BOOK";
  targetId: string;
  locale?: string;
}

export interface CheckoutSession {
  orderId: string;
  orderNumber: string;
  gatewayKey: string;
  redirectUrl: string;
  providerReference: string;
  amountCents: number;
  currencyCode: string;
  platformFeeCents: number;
  sellerNetCents: number;
}

export interface CheckoutConfirmation {
  orderId: string;
  status: string;
  confirmed: boolean;
}

async function loadPricedTarget(input: InitiateCheckoutInput) {
  const target =
    input.targetType === "ARTICLE"
      ? await contentRepository.findArticleById(input.targetId)
      : await contentRepository.findBookById(input.targetId);

  if (!target) throw notFound("Content not found");
  if (target.status !== "PUBLISHED") throw badRequest("Content is not available for purchase");
  if (target.access !== "PAID") throw badRequest("Content is not paid");
  if (target.priceCents <= 0) throw paymentRequired("Content price is not set");

  return target;
}

async function findStripeGateway(): Promise<{
  credentials: StripeCredentials;
  key: string;
} | null> {
  const settings = await getPlatformSettings();

  let gateway = null;
  if (settings.defaultGatewayKey) {
    const candidate = await prisma.paymentGateway.findUnique({
      where: { key: settings.defaultGatewayKey },
    });
    if (candidate?.adapter === "stripe" && candidate.isEnabled && candidate.credentialsEncrypted) {
      gateway = candidate;
    }
  }

  if (!gateway) {
    gateway = await prisma.paymentGateway.findFirst({
      where: { adapter: "stripe", isEnabled: true, credentialsEncrypted: { not: null } },
      orderBy: { sortOrder: "asc" },
    });
  }

  if (!gateway?.credentialsEncrypted) return null;
  return {
    key: gateway.key,
    credentials: decryptCredentials<StripeCredentials>(gateway.credentialsEncrypted),
  };
}

export async function initiateCheckout(
  buyerId: string,
  input: InitiateCheckoutInput,
): Promise<CheckoutSession> {
  const target = await loadPricedTarget(input);
  const buyer = await prisma.user.findUnique({
    where: { id: buyerId },
    select: { id: true, email: true },
  });
  if (!buyer) throw notFound("Buyer not found");

  // Fetch author email separately (contentRepository may not include it)
  const authorId = target.authorId;
  const author = await prisma.user.findUnique({ where: { id: authorId }, select: { email: true } });
  if (author && buyer.email === author.email) {
    throw badRequest("You cannot purchase your own content");
  }

  const currency = await contentRepository.findActiveCurrency(target.currencyCode);
  if (!currency) throw badRequest("Currency is not enabled", { field: "currencyCode" });

  const product = await prisma.product.findFirst({
    where: {
      status: "ACTIVE",
      ...(input.targetType === "ARTICLE"
        ? { articleId: input.targetId }
        : { bookId: input.targetId }),
    },
    select: { id: true, sellerId: true, title: true, priceCents: true, currencyCode: true },
  });
  if (!product) throw notFound("Product not found");

  const settings = await getPlatformSettings();
  const platformFeeCents = calcPlatformFee(product.priceCents, settings.platformFeeBps);
  const sellerNetCents = calcSellerNet(product.priceCents, settings.platformFeeBps);
  const number = `ORD-${new Date().getUTCFullYear()}-${orderNumber()}`;

  const order = await prisma.order.create({
    data: {
      number,
      buyerId,
      sellerId: product.sellerId,
      productId: product.id,
      amountCents: product.priceCents,
      feeBps: settings.platformFeeBps,
      platformFeeCents,
      sellerNetCents,
      currencyCode: product.currencyCode,
      status: "PENDING",
    },
  });

  const { gateway, credentials, adapter } = await resolveActiveGateway();

  const successUrl = absoluteUrl(
    `/${input.locale ?? "en"}/checkout/success?order=${order.id}&gateway=${gateway.key}`,
  );
  const cancelUrl = absoluteUrl(`/${input.locale ?? "en"}/checkout/cancel?order=${order.id}`);

  const request: CheckoutRequest = {
    amountCents: product.priceCents,
    currencyCode: product.currencyCode,
    customerEmail: buyer.email,
    metadata: {
      orderId: order.id,
      orderNumber: order.number,
      targetType: input.targetType,
      targetId: input.targetId,
      productTitle: product.title,
      buyerId,
      sellerId: product.sellerId,
      gatewayKey: gateway.key,
    },
    successUrl,
    cancelUrl,
    publicConfig: (gateway.publicConfig ?? {}) as Record<string, unknown>,
  };

  const checkout = await adapter.createCheckout(credentials, request);

  await prisma.order.update({
    where: { id: order.id },
    data: {
      stripeCheckoutSessionId: checkout.sessionId,
      stripePaymentIntentId: checkout.providerReference,
    },
  });

  logger.info(
    { orderId: order.id, gateway: gateway.key, amountCents: product.priceCents },
    "Checkout initiated",
  );

  return {
    orderId: order.id,
    orderNumber: order.number,
    gatewayKey: gateway.key,
    redirectUrl: checkout.redirectUrl,
    providerReference: checkout.providerReference,
    amountCents: product.priceCents,
    currencyCode: product.currencyCode,
    platformFeeCents,
    sellerNetCents,
  };
}

export async function completeCheckout(
  orderId: string,
  paymentIntentId?: string | null,
): Promise<{ completed: boolean; orderId: string }> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { product: true },
  });
  if (!order) throw notFound("Order not found");
  if (order.status === "PAID") return { completed: false, orderId: order.id };
  if (order.status !== "PENDING")
    throw badRequest(`Order cannot be completed in status ${order.status}`);

  const targetType = order.product.articleId ? "ARTICLE" : "BOOK";
  const targetId = order.product.articleId ?? order.product.bookId;

  await prisma.$transaction([
    prisma.order.update({
      where: { id: order.id },
      data: {
        status: "PAID",
        paidAt: new Date(),
        ...(paymentIntentId ? { stripePaymentIntentId: paymentIntentId } : {}),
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

  logger.info({ orderId }, "Checkout completed — entitlement granted");
  return { completed: true, orderId: order.id };
}

async function verifyWithStripe(order: {
  id: string;
  stripeCheckoutSessionId: string | null;
  stripePaymentIntentId: string | null;
}): Promise<boolean> {
  const gateway = await findStripeGateway();
  if (!gateway) return false;

  const stripe = new Stripe(gateway.credentials.secretKey);

  if (order.stripeCheckoutSessionId) {
    const session = await stripe.checkout.sessions.retrieve(order.stripeCheckoutSessionId);
    if (session.metadata?.orderId && session.metadata.orderId !== order.id) return false;
    if (session.payment_status === "paid") {
      const intent =
        typeof session.payment_intent === "string"
          ? session.payment_intent
          : (session.payment_intent?.id ?? null);
      await completeCheckout(order.id, intent);
      return true;
    }
    return false;
  }

  if (order.stripePaymentIntentId) {
    const intent = await stripe.paymentIntents.retrieve(order.stripePaymentIntentId);
    if (intent.metadata?.orderId && intent.metadata.orderId !== order.id) return false;
    if (intent.status === "succeeded") {
      await completeCheckout(order.id, intent.id);
      return true;
    }
  }

  return false;
}

/**
 * Buyer-facing confirmation. Never marks an order paid from the client alone:
 * it asks the payment provider (Stripe when available) and otherwise waits for
 * the webhook / admin confirmation.
 */
export async function confirmCheckoutForBuyer(
  orderId: string,
  buyerId: string,
): Promise<CheckoutConfirmation> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      buyerId: true,
      status: true,
      stripeCheckoutSessionId: true,
      stripePaymentIntentId: true,
    },
  });
  if (!order) throw notFound("Order not found");
  if (order.buyerId !== buyerId) throw forbidden();

  if (order.status === "PAID") {
    return { orderId: order.id, status: order.status, confirmed: true };
  }

  if (order.status === "PENDING") {
    try {
      await verifyWithStripe(order);
    } catch (error) {
      logger.warn(
        { err: error, orderId },
        "Provider confirmation check failed; waiting for webhook",
      );
    }
  }

  const refreshed = await prisma.order.findUnique({
    where: { id: orderId },
    select: { status: true },
  });
  const status = refreshed?.status ?? order.status;
  return { orderId, status, confirmed: status === "PAID" };
}
