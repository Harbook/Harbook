import { customAlphabet } from "nanoid";
import { prisma } from "@/server/database/prisma";
import { badRequest, notFound, paymentRequired } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import { contentRepository } from "@/server/content/content.repository";
import { getPlatformSettings } from "@/server/payments/settings.service";
import { resolveActiveGateway } from "@/server/payments/gateway.service";
import { calcGatewayFee } from "@/server/payments/gateway-fee";
import { calcPlatformFee, calcSellerNet } from "@/config/pricing";
import { absoluteUrl } from "@/lib/utils";
import type { CheckoutRequest } from "@/server/payments/adapters/types";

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
  /** Provider processing cost absorbed by the platform. */
  gatewayFeeCents: number;
}

export interface CheckoutConfirmation {
  orderId: string;
  status: string;
  confirmed: boolean;
}

/**
 * Optional adapter capability: ask the provider whether a reference is paid.
 * Probed structurally so gateways without a status API simply fall back to
 * waiting for the webhook, and no adapter is ever hardcoded here.
 */
interface VerifiableAdapter {
  getPaymentStatus?(
    credentials: unknown,
    reference: string,
  ): Promise<{ paid: boolean; reference?: string }>;
}

/** CHANGE (gateway-console): normalise the admin-managed currency list. */
function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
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

/**
 * CHANGE (gateway-console): every constraint below is read from the gateway
 * row the admin configured — capabilities, currency list and charge window.
 * Nothing about a specific provider is baked into this service.
 */
function assertGatewayAcceptsCharge(
  gateway: {
    key: string;
    supportsPayments: boolean;
    supportedCurrencies: unknown;
    minAmountCents: number | null;
    maxAmountCents: number | null;
  },
  amountCents: number,
  currencyCode: string,
): void {
  if (!gateway.supportsPayments) {
    throw badRequest("The default payment gateway does not accept payments", {
      field: "defaultGatewayKey",
    });
  }

  const supported = asStringArray(gateway.supportedCurrencies).map((code) => code.toUpperCase());
  if (supported.length > 0 && !supported.includes(currencyCode.toUpperCase())) {
    throw badRequest(`The default payment gateway does not support ${currencyCode}`, {
      field: "currencyCode",
    });
  }

  if (gateway.minAmountCents !== null && amountCents < gateway.minAmountCents) {
    throw badRequest("This amount is below the payment gateway minimum", { field: "priceCents" });
  }
  if (gateway.maxAmountCents !== null && amountCents > gateway.maxAmountCents) {
    throw badRequest("This amount exceeds the payment gateway maximum", { field: "priceCents" });
  }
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

  const author = await prisma.user.findUnique({
    where: { id: target.authorId },
    select: { email: true },
  });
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

  // Resolve the gateway BEFORE writing an order: a disabled checkout or a
  // misconfigured provider must not leave orphan PENDING rows behind.
  const { gateway, credentials, adapter } = await resolveActiveGateway();

  // CHANGE (gateway-console): reject early when the configured gateway cannot
  // serve this charge, instead of letting the provider fail mid-checkout.
  assertGatewayAcceptsCharge(gateway, product.priceCents, product.currencyCode);

  const platformFeeCents = calcPlatformFee(product.priceCents, settings.platformFeeBps);
  const sellerNetCents = calcSellerNet(product.priceCents, settings.platformFeeBps);
  const gatewayFee = calcGatewayFee(
    product.priceCents,
    {
      feeType: gateway.feeType,
      feeFixedCents: gateway.feeFixedCents,
      feePercentBps: gateway.feePercentBps,
      feeCurrencyCode: gateway.feeCurrencyCode,
    },
    product.currencyCode,
  );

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
      gatewayFeeCents: gatewayFee.feeCents,
      gatewayKey: gateway.key,
      currencyCode: product.currencyCode,
      status: "PENDING",
    },
  });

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

  let checkout;
  try {
    checkout = await adapter.createCheckout(credentials, request);
  } catch (error) {
    // The buyer never reached a payment page: close the order instead of
    // leaving it pending forever.
    await prisma.order.update({
      where: { id: order.id },
      data: { status: "FAILED" },
    });
    throw error;
  }

  await prisma.order.update({
    where: { id: order.id },
    data: {
      stripeCheckoutSessionId: checkout.sessionId,
      stripePaymentIntentId: checkout.providerReference,
    },
  });

  logger.info(
    {
      orderId: order.id,
      gateway: gateway.key,
      amountCents: product.priceCents,
      gatewayFeeCents: gatewayFee.feeCents,
    },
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
    gatewayFeeCents: gatewayFee.feeCents,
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

/**
 * Ask the gateway that owns this order whether the charge settled.
 *
 * CHANGE (gateway-console): the order stores `gatewayKey`, so we probe that
 * gateway first instead of blindly trying every enabled provider with a
 * reference it has never seen. The default gateway and the remaining enabled
 * ones stay as fallbacks for orders created before gateway tracking.
 */
async function verifyWithProvider(order: {
  id: string;
  gatewayKey: string | null;
  stripeCheckoutSessionId: string | null;
  stripePaymentIntentId: string | null;
}): Promise<boolean> {
  const reference = order.stripePaymentIntentId ?? order.stripeCheckoutSessionId;
  if (!reference) return false;

  const settings = await getPlatformSettings();
  const candidates = await prisma.paymentGateway.findMany({
    where: { isEnabled: true, supportsPayments: true, credentialsEncrypted: { not: null } },
    orderBy: [{ sortOrder: "asc" }],
  });
  if (candidates.length === 0) return false;

  const rank = (key: string): number => {
    if (order.gatewayKey && key === order.gatewayKey) return 0;
    if (settings.defaultGatewayKey && key === settings.defaultGatewayKey) return 1;
    return 2;
  };
  const ordered = [...candidates].sort((a, b) => rank(a.key) - rank(b.key));

  const { getAdapter } = await import("@/server/payments/gateway-registry");
  const { decryptCredentials } = await import("@/server/payments/credentials.crypto");

  for (const row of ordered) {
    const adapter = getAdapter(row.adapter) as unknown as VerifiableAdapter | undefined;
    if (!adapter?.getPaymentStatus || !row.credentialsEncrypted) continue;

    try {
      const result = await adapter.getPaymentStatus(
        decryptCredentials<unknown>(row.credentialsEncrypted),
        reference,
      );
      if (result.paid) {
        await completeCheckout(order.id, result.reference ?? reference);
        return true;
      }
    } catch (error) {
      logger.warn(
        { err: error, orderId: order.id, gateway: row.key },
        "Provider status check failed",
      );
    }
  }

  return false;
}

/**
 * Buyer-facing confirmation. Never marks an order paid from the client alone:
 * it asks the provider when the adapter supports it, and otherwise waits for
 * the webhook or an admin confirmation.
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
      // CHANGE (gateway-console): needed to probe the owning gateway first.
      gatewayKey: true,
      stripeCheckoutSessionId: true,
      stripePaymentIntentId: true,
    },
  });
  if (!order) throw notFound("Order not found");
  if (order.buyerId !== buyerId) {
    const { forbidden } = await import("@/server/core/errors");
    throw forbidden();
  }

  if (order.status === "PAID") {
    return { orderId: order.id, status: order.status, confirmed: true };
  }

  if (order.status === "PENDING") {
    await verifyWithProvider(order).catch((error) =>
      logger.warn({ err: error, orderId }, "Provider confirmation failed; waiting for webhook"),
    );
  }

  const refreshed = await prisma.order.findUnique({
    where: { id: orderId },
    select: { status: true },
  });
  const status = refreshed?.status ?? order.status;
  return { orderId, status, confirmed: status === "PAID" };
}
