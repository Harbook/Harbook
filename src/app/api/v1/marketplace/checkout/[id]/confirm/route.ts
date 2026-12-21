import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams } from "@/server/core/validation";
import { notFound, forbidden } from "@/server/core/errors";

type Params = { id: string };

/** Checkout sessions expire after 30 minutes — matches the adapter window. */
const SESSION_TTL_MS = 30 * 60_000;

/**
 * GET /api/v1/marketplace/checkout/[id]/confirm
 * Returns checkout session details for the buyer to confirm before payment.
 *
 * CHANGE (dynamic-gateways): the response carries the resolved gateway's
 * presentation fields and provider-agnostic references, so the buyer UI never
 * needs to know which provider is configured. Legacy `stripe*` keys are kept
 * for older clients.
 */
export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);

    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        product: {
          include: {
            article: {
              select: {
                id: true,
                title: true,
                slug: true,
                coverImageUrl: true,
                author: { select: { username: true } },
              },
            },
            book: {
              select: {
                id: true,
                title: true,
                slug: true,
                coverImageUrl: true,
                author: { select: { username: true } },
              },
            },
          },
        },
        buyer: { select: { id: true, username: true, email: true } },
        seller: { select: { id: true, username: true, name: true } },
      },
    });

    if (!order) throw notFound("Order not found");
    if (order.buyerId !== auth!.userId) throw forbidden("This order does not belong to you");
    if (order.status !== "PENDING") {
      throw forbidden(`Order is already ${order.status.toLowerCase()}`);
    }

    const target = order.product.article ?? order.product.book;
    const targetType = order.product.articleId ? "ARTICLE" : "BOOK";

    // CHANGE (dynamic-gateways): resolve the provider from the order itself.
    const gateway = order.gatewayKey
      ? await prisma.paymentGateway.findUnique({
          where: { key: order.gatewayKey },
          select: {
            key: true,
            name: true,
            logoUrl: true,
            mode: true,
            adapter: true,
            isEnabled: true,
            credentialsEncrypted: true,
          },
        })
      : null;

    return ok({
      checkout: {
        id: order.id,
        status: order.status,
        amountCents: order.amountCents,
        platformFeeCents: order.platformFeeCents,
        sellerNetCents: order.sellerNetCents,
        gatewayFeeCents: order.gatewayFeeCents,
        currencyCode: order.currencyCode,
        targetType,
        // CHANGE: lets a generic payment button re-initiate without extra lookups.
        productId: order.productId,
        targetId: order.product.articleId ?? order.product.bookId,
        target: {
          id: target?.id,
          title: target?.title,
          slug: target?.slug,
          coverImageUrl: target?.coverImageUrl,
          authorUsername: target?.author.username,
        },
        seller: {
          id: order.seller.id,
          username: order.seller.username,
          name: order.seller.name,
        },
        buyer: {
          id: order.buyer.id,
          username: order.buyer.username,
          email: order.buyer.email,
        },
        // Provider-agnostic references.
        sessionId: order.stripeCheckoutSessionId,
        providerReference: order.stripePaymentIntentId,
        // Legacy keys — kept so existing clients keep working.
        stripeCheckoutSessionId: order.stripeCheckoutSessionId,
        stripePaymentIntentId: order.stripePaymentIntentId,
        gatewayKey: order.gatewayKey,
        gateway: gateway
          ? {
              key: gateway.key,
              name: gateway.name,
              logoUrl: gateway.logoUrl,
              mode: gateway.mode,
              adapter: gateway.adapter,
              isEnabled: gateway.isEnabled,
              isReady: gateway.credentialsEncrypted !== null,
            }
          : null,
        createdAt: order.createdAt.toISOString(),
        expiresAt: new Date(order.createdAt.getTime() + SESSION_TTL_MS).toISOString(),
      },
    });
  },
  { auth: true, rateLimit: { limit: 30, windowSeconds: 60, name: "checkout:session" } },
);
