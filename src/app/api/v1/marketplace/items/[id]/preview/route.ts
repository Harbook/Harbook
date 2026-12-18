import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams } from "@/server/core/validation";
import { notFound } from "@/server/core/errors";
import { hasEntitlement } from "@/server/content/entitlement.service";
import { truncate } from "@/lib/utils";

type Params = { id: string };

/** Safe storefront preview: never returns full paid content. */
export const GET = withApi<Params>(async (req: NextRequest, { auth, params }) => {
  const { id } = parseParams(params, idParamSchema);

  const product = await prisma.product.findUnique({
    where: { id },
    include: {
      article: {
        select: {
          id: true,
          slug: true,
          title: true,
          excerpt: true,
          contentText: true,
          coverImageUrl: true,
          access: true,
          priceCents: true,
          currencyCode: true,
          author: { select: { username: true, name: true, avatarUrl: true } },
        },
      },
      book: {
        select: {
          id: true,
          slug: true,
          title: true,
          description: true,
          coverImageUrl: true,
          access: true,
          priceCents: true,
          currencyCode: true,
          author: { select: { username: true, name: true, avatarUrl: true } },
          chapters: {
            where: { status: "PUBLISHED", isFreePreview: true },
            orderBy: { orderIndex: "asc" },
            take: 1,
            select: { id: true, title: true, contentText: true },
          },
        },
      },
      seller: { select: { id: true, username: true, name: true, avatarUrl: true } },
    },
  });

  if (!product) throw notFound("Product not found");

  const target = product.article ?? product.book;
  if (!target) throw notFound("Product target not found");

  const targetType = product.article ? "ARTICLE" : "BOOK";
  const owned = auth
    ? product.sellerId === auth.userId || (await hasEntitlement(auth.userId, targetType, target.id))
    : false;

  const previewText = product.article
    ? (product.article.excerpt ?? truncate(product.article.contentText, 420))
    : (product.book?.description ??
      (product.book?.chapters[0] ? truncate(product.book.chapters[0].contentText, 420) : null));

  return ok({
    preview: {
      productId: product.id,
      targetType,
      targetId: target.id,
      slug: target.slug,
      title: target.title,
      coverImageUrl: target.coverImageUrl,
      access: target.access,
      priceCents: target.priceCents,
      currencyCode: target.currencyCode,
      author: target.author,
      seller: product.seller,
      excerpt: previewText,
      freeChapter: product.book?.chapters[0]
        ? { id: product.book.chapters[0].id, title: product.book.chapters[0].title }
        : null,
      locked: !owned && target.access !== "FREE",
      owned,
    },
  });
});
