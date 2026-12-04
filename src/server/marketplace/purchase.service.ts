import { prisma } from "@/server/database/prisma";
import { badRequest, forbidden, notFound } from "@/server/core/errors";
import { hasEntitlement } from "@/server/content/entitlement.service";
import { marketplaceRepository } from "@/server/marketplace/marketplace.repository";
import { initiateCheckout, type CheckoutSession } from "@/server/payments/checkout.service";

/**
 * Buyer-facing entry point: validates entitlements, then hands off to the
 * checkout service which creates the PENDING order + Stripe session.
 */
export async function buyProduct(
  buyerId: string,
  productId: string,
  locale?: string,
): Promise<CheckoutSession> {
  const product = await marketplaceRepository.findProductById(productId);
  if (!product || product.status !== "ACTIVE") throw notFound("Product not found");

  if (product.sellerId === buyerId) {
    throw badRequest("You cannot purchase your own product");
  }

  const targetType = product.article ? "ARTICLE" : "BOOK";
  const targetId = product.article?.id ?? product.book?.id;
  if (!targetId) throw notFound("Product target not found");

  if (await hasEntitlement(buyerId, targetType, targetId)) {
    throw badRequest("You already own this content");
  }

  return initiateCheckout(buyerId, { targetType, targetId, locale });
}

/**
 * Convenience confirmation helper called by /checkout/success (client side).
 * The webhook is the source of truth; this endpoint just redirects the buyer
 * to their library while Stripe finishes its async confirmation.
 */
export async function confirmOrderForBuyer(
  orderId: string,
  buyerId: string,
): Promise<{ status: string }> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { buyerId: true, status: true },
  });
  if (!order) throw notFound("Order not found");
  if (order.buyerId !== buyerId) throw forbidden();
  return { status: order.status };
}
