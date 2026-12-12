import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams } from "@/server/core/validation";
import { notFound, forbidden } from "@/server/core/errors";

type Params = { id: string };

/**
 * GET /api/v1/marketplace/checkout/[id]
 * Returns checkout session details for the buyer to confirm before payment.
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

    return ok({
      checkout: {
        id: order.id,
        status: order.status,
        amountCents: order.amountCents,
        platformFeeCents: order.platformFeeCents,
        sellerNetCents: order.sellerNetCents,
        currencyCode: order.currencyCode,
        targetType,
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
        stripeCheckoutSessionId: order.stripeCheckoutSessionId,
        stripePaymentIntentId: order.stripePaymentIntentId,
        createdAt: order.createdAt.toISOString(),
        expiresAt: new Date(order.createdAt.getTime() + 30 * 60_000).toISOString(),
      },
    });
  },
  { auth: true, rateLimit: { limit: 30, windowSeconds: 60, name: "checkout:session" } },
);
