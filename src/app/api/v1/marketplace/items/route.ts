import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { created, ok, paginated } from "@/server/core/response";
import { paginationQuerySchema, parseBody, parseQuery, z } from "@/server/core/validation";
import { badRequest, notFound } from "@/server/core/errors";
import { listProducts, ensureProduct } from "@/server/marketplace/product.service";
import { hasEntitlement } from "@/server/content/entitlement.service";
import { ArticleRecord, BookRecord, contentRepository } from "@/server/content/content.repository";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("marketplace:items");

const listQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  sellerId: z.string().min(1).max(64).optional(),
  mine: z.coerce.boolean().optional(),
  status: z.enum(["DRAFT", "ACTIVE", "PAUSED", "ARCHIVED"]).optional(),
  sort: z.enum(["recent", "popular", "price_asc", "price_desc"]).optional(),
  targetType: z.enum(["ARTICLE", "BOOK"]).optional(),
  targetId: z.string().min(1).max(64).optional(),
});

const createSchema = z.object({
  targetType: z.enum(["ARTICLE", "BOOK"]),
  targetId: z.string().min(1).max(64),
  priceCents: z.coerce.number().int().min(1),
  currencyCode: z.string().length(3),
  compareAtPriceCents: z.coerce.number().int().min(0).nullish(),
  description: z.string().max(2000).nullish(),
});

/**
 * Resolves the sellable product for a published paid content item.
 * If the author never created a listing, one is derived from the price the
 * author already set on the content — no buyer-supplied pricing is accepted.
 */
async function resolveProductForTarget(
  targetType: "ARTICLE" | "BOOK",
  targetId: string,
) {
  const existing = await prisma.product.findFirst({
    where:
      targetType === "ARTICLE"
        ? { articleId: targetId }
        : { bookId: targetId },
    include: {
      seller: {
        select: {
          id: true,
          username: true,
          name: true,
          avatarUrl: true,
        },
      },
    },
  });

  if (existing) return existing;

  // Fetch and normalize the content without losing type safety.
  const target =
    targetType === "ARTICLE"
      ? await contentRepository.findArticleById(targetId)
      : await contentRepository.findBookById(targetId);

  if (!target) {
    throw notFound("Content not found");
  }

  if (
    target.status !== "PUBLISHED" ||
    target.access !== "PAID" ||
    target.priceCents <= 0
  ) {
    throw notFound("This content is not for sale");
  }

  const currency = await contentRepository.findActiveCurrency(
    target.currencyCode,
  );

  if (!currency) {
    throw badRequest("Currency is no longer enabled for this content");
  }

  // Resolve type-specific fields explicitly.
  const description =
    targetType === "ARTICLE"
      ? (target as ArticleRecord).excerpt
      : (target as BookRecord).description;

  /**
   * CHANGE (race-safety): two concurrent first clicks on the same BuyButton
   * used to both pass the `existing` check above and both call create, hitting
   * the @@unique([articleId]) / @@unique([bookId]) constraint and surfacing a
   * 500 to the buyer. Re-check inside a transaction and fall back to the
   * winner's row on a unique violation.
   */
  const sellerInclude = {
    seller: { select: { id: true, username: true, name: true, avatarUrl: true } },
  } as const;

  const product = await prisma.$transaction(async (tx) => {
    const again = await tx.product.findFirst({
      where: targetType === "ARTICLE" ? { articleId: targetId } : { bookId: targetId },
      include: sellerInclude,
    });
    if (again) return again;

    return tx.product.create({
      data: {
        sellerId: target.authorId,
        type: targetType,
        ...(targetType === "ARTICLE" ? { articleId: targetId } : { bookId: targetId }),
        slug: target.slug,
        title: target.title,
        description,
        coverImageUrl: target.coverImageUrl,
        priceCents: target.priceCents,
        currencyCode: target.currencyCode,
        status: "ACTIVE",
        publishedAt: target.publishedAt ?? new Date(),
      },
      include: sellerInclude,
    });
  });

  logger.info(
    { productId: product.id, targetType, targetId },
    "Product resolved for paid content",
  );

  return product;
}

/**
 * CHANGE (access-control): public read. The BuyButton on a content page is
 * rendered for guests too; without an explicit `auth: false` the route
 * inherits withApi's default and a guest gets 401 → lookup.isError →
 * "notAvailable" instead of the purchase CTA.
 */
export const GET = withApi(async (req: NextRequest, { auth }) => {
  const query = parseQuery(req, listQuerySchema);

  // Targeted lookup used by the Buy button on content pages.
  if (query.targetType && query.targetId) {
    const product = await resolveProductForTarget(query.targetType, query.targetId);
    const isAuthor = auth?.userId === product.sellerId;
    const owned =
      isAuthor ||
      (auth ? await hasEntitlement(auth.userId, query.targetType, query.targetId) : false);

    return ok({
      product: {
        id: product.id,
        slug: product.slug,
        title: product.title,
        type: product.type,
        priceCents: product.priceCents,
        currencyCode: product.currencyCode,
        status: product.status,
        seller: product.seller,
      },
      owned,
      isAuthor,
    });
  }

  const result = await listProducts(query, {
    userId: auth?.userId ?? null,
    permissions: auth?.permissions ?? [],
  });
  return paginated(result.items, result.meta);
}, { auth: false });

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, createSchema);
    const product = await ensureProduct(input, {
      userId: auth!.userId,
      permissions: auth!.permissions,
    });
    return created({ product });
  },
  {
    auth: true,
    permissions: ["marketplace:sell"],
    requireVerifiedEmail: true,
    rateLimit: { limit: 30, windowSeconds: 60, name: "marketplace:items:create" },
  },
);