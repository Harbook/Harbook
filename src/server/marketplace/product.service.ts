import type { Prisma } from "@prisma/client";
import { badRequest, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { hasPermission } from "@/config/permissions";
import {
  marketplaceRepository,
  type ProductRecord,
} from "@/server/marketplace/marketplace.repository";
import { contentRepository } from "@/server/content/content.repository";
import type { PaginationQuery } from "@/types/api.types";
import type { Paginated } from "@/types/api.types";

export interface ProductCard {
  id: string;
  slug: string;
  type: "ARTICLE" | "BOOK";
  targetId: string;
  targetSlug: string;
  title: string;
  description: string | null;
  coverImageUrl: string | null;
  priceCents: number;
  currencyCode: string;
  compareAtPriceCents: number | null;
  status: string;
  salesCount: number;
  publishedAt: string | null;
  seller: { id: string; username: string; name: string | null; avatarUrl: string | null };
}

function mapCard(record: ProductRecord): ProductCard {
  const isArticle = Boolean(record.article);
  return {
    id: record.id,
    slug: record.slug,
    type: isArticle ? "ARTICLE" : "BOOK",
    targetId: isArticle ? record.article!.id : record.book!.id,
    targetSlug: isArticle ? record.article!.slug : record.book!.slug,
    title: record.title,
    description: record.description,
    coverImageUrl: record.coverImageUrl,
    priceCents: record.priceCents,
    currencyCode: record.currencyCode,
    compareAtPriceCents: record.compareAtPriceCents,
    status: record.status,
    salesCount: record.salesCount,
    publishedAt: record.publishedAt?.toISOString() ?? null,
    seller: record.seller,
  };
}

export async function listProducts(
  query: PaginationQuery & {
    q?: string;
    sellerId?: string;
    mine?: boolean;
    status?: "DRAFT" | "ACTIVE" | "PAUSED" | "ARCHIVED";
    sort?: "recent" | "popular" | "price_asc" | "price_desc";
  },
  viewer: { userId: string | null; permissions: string[] },
): Promise<Paginated<ProductCard>> {
  const { page, pageSize, skip, take } = getPagination(query);
  const mine = query.mine === true && viewer.userId !== null;
  const isAdmin = hasPermission(viewer.permissions, "admin:marketplace");

  const where: Prisma.ProductWhereInput = {
    // Public users see only ACTIVE products; sellers see their own; admins see everything.
    ...(mine && viewer.userId ? { sellerId: viewer.userId } : {}),
    ...(!mine && !isAdmin ? { status: "ACTIVE" } : {}),
    /**
     * CHANGE (access-control): a Product can outlive its content. Archiving or
     * unpublishing the book/article left the listing ACTIVE, so /marketplace
     * kept advertising a work whose page now 404s or shows a lock screen with
     * no purchasable target. Public browse must join the content status.
     */
    ...(!mine && !isAdmin
      ? {
          OR: [{ article: { status: "PUBLISHED" } }, { book: { status: "PUBLISHED" } }],
        }
      : {}),
    ...(query.sellerId && (isAdmin || mine) ? { sellerId: query.sellerId } : {}),
    ...(query.status && (isAdmin || mine) ? { status: query.status } : {}),
    ...(query.q
      ? {
          OR: [
            { title: { contains: query.q, mode: "insensitive" } },
            { description: { contains: query.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const orderBy: Prisma.ProductOrderByWithRelationInput = (() => {
    switch (query.sort) {
      case "popular":
        return { salesCount: "desc" };
      case "price_asc":
        return { priceCents: "asc" };
      case "price_desc":
        return { priceCents: "desc" };
      default:
        return { publishedAt: "desc" };
    }
  })();

  const [rows, total] = await Promise.all([
    marketplaceRepository.findProducts(where, skip, take, orderBy),
    marketplaceRepository.countProducts(where),
  ]);

  return paginatedResult(rows.map(mapCard), total, page, pageSize);
}

export async function getProduct(idOrSlug: string) {
  const record =
    (await marketplaceRepository.findProductById(idOrSlug)) ??
    (await marketplaceRepository.findProductBySlug(idOrSlug));
  if (!record) throw notFound("Product not found");
  return mapCard(record);
}

export interface CreateProductInput {
  targetType: "ARTICLE" | "BOOK";
  targetId: string;
  priceCents: number;
  currencyCode: string;
  compareAtPriceCents?: number | null;
  description?: string | null;
}

/**
 * Auto-publishes an ACTIVE product row for an already-published paid content.
 * The price and currency come from the underlying article/book, so sellers
 * change the price in the editor — this just flips the switch.
 */
export async function ensureProduct(
  input: CreateProductInput,
  viewer: { userId: string; permissions: string[] },
): Promise<ProductCard> {
  const target =
    input.targetType === "ARTICLE"
      ? await contentRepository.findArticleById(input.targetId)
      : await contentRepository.findBookById(input.targetId);

  if (!target) throw notFound("Content not found");
  if (target.authorId !== viewer.userId && !hasPermission(viewer.permissions, "admin:content")) {
    throw forbidden();
  }
  if (target.status !== "PUBLISHED" || target.access !== "PAID") {
    throw badRequest("Content must be published and marked as paid before listing");
  }
  if (input.priceCents <= 0) {
    throw badRequest("Price must be greater than zero", { field: "priceCents" });
  }

  const existing = await marketplaceRepository.findProductByTarget(
    input.targetType,
    input.targetId,
  );
  if (existing) {
    const updated = await marketplaceRepository.updateProduct(existing.id, {
      priceCents: input.priceCents,
      currencyCode: input.currencyCode,
      compareAtPriceCents: input.compareAtPriceCents ?? null,
      ...(input.description !== undefined ? { description: input.description } : {}),
      status: "ACTIVE",
      publishedAt: existing.publishedAt ?? new Date(),
    });
    return mapCard(updated);
  }

  const currency = await contentRepository.findActiveCurrency(input.currencyCode);
  if (!currency) throw badRequest("Currency is not enabled", { field: "currencyCode" });

  const slug = target.slug;
  const product = await marketplaceRepository.createProduct({
    sellerId: target.authorId,
    type: input.targetType,
    ...(input.targetType === "ARTICLE"
      ? { articleId: input.targetId }
      : { bookId: input.targetId }),
    slug,
    title: target.title,
    description:
      input.description ??
      (input.targetType === "BOOK" ? (target as { description: string | null }).description : null),
    coverImageUrl: target.coverImageUrl,
    priceCents: input.priceCents,
    currencyCode: input.currencyCode,
    compareAtPriceCents: input.compareAtPriceCents ?? null,
    status: "ACTIVE",
    publishedAt: new Date(),
  });

  return mapCard(product);
}
