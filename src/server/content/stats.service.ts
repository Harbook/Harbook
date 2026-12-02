import { prisma } from "@/server/database/prisma";
import { notFound, forbidden } from "@/server/core/errors";
import { hasPermission } from "@/config/permissions";

export interface ArticleStats {
  id: string;
  title: string;
  slug: string;
  status: string;
  access: string;
  priceCents: number;
  currencyCode: string;
  wordCount: number;
  readingMinutes: number;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  bookmarkCount: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  category: { id: string; slug: string; name: string } | null;
  tags: Array<{ id: string; slug: string; name: string }>;
  ordersCount: number;
  revenueCents: number;
  subscribersGranted: number;
}

export interface BookStats {
  id: string;
  title: string;
  slug: string;
  status: string;
  access: string;
  priceCents: number;
  currencyCode: string;
  wordCount: number;
  pageCount: number | null;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  ratingAvg: number;
  ratingCount: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  chapterCount: number;
  publishedChapterCount: number;
  ordersCount: number;
  revenueCents: number;
  subscribersGranted: number;
  category: { id: string; slug: string; name: string } | null;
  tags: Array<{ id: string; slug: string; name: string }>;
}

function readingTime(wordCount: number): number {
  return Math.max(1, Math.ceil(wordCount / 200));
}

async function assertArticleOwner(articleId: string, viewer: { userId: string; permissions: string[] }) {
  const article = await prisma.article.findUnique({
    where: { id: articleId },
    select: { id: true, authorId: true },
  });
  if (!article) throw notFound("Article not found");
  if (
    article.authorId !== viewer.userId &&
    !hasPermission(viewer.permissions, "admin:content")
  ) {
    throw forbidden("You do not have access to this article.");
  }
  return article;
}

async function assertBookOwner(bookId: string, viewer: { userId: string; permissions: string[] }) {
  const book = await prisma.book.findUnique({
    where: { id: bookId },
    select: { id: true, authorId: true },
  });
  if (!book) throw notFound("Book not found");
  if (
    book.authorId !== viewer.userId &&
    !hasPermission(viewer.permissions, "admin:content")
  ) {
    throw forbidden("You do not have access to this book.");
  }
  return book;
}

export async function getArticleStats(
  articleId: string,
  viewer: { userId: string; permissions: string[] },
): Promise<ArticleStats> {
  await assertArticleOwner(articleId, viewer);

  const article = await prisma.article.findUnique({
    where: { id: articleId },
    include: {
      category: { select: { id: true, slug: true, name: true } },
      tags: { include: { tag: { select: { id: true, slug: true, name: true } } } },
      product: { select: { id: true } },
    },
  });
  if (!article) throw notFound("Article not found");

  const [ordersAgg, entitlementsAgg] = await Promise.all([
    article.product
      ? prisma.order.aggregate({
          where: { productId: article.product.id, status: "PAID" },
          _sum: { sellerNetCents: true },
          _count: true,
        })
      : Promise.resolve({ _sum: { sellerNetCents: 0 }, _count: 0 }),
    prisma.entitlement.count({
      where: { targetType: "ARTICLE", targetId: articleId },
    }),
  ]);

  return {
    id: article.id,
    title: article.title,
    slug: article.slug,
    status: article.status,
    access: article.access,
    priceCents: article.priceCents,
    currencyCode: article.currencyCode,
    wordCount: article.wordCount,
    readingMinutes: readingTime(article.wordCount),
    viewCount: article.viewCount,
    likeCount: article.likeCount,
    commentCount: article.commentCount,
    bookmarkCount: article.bookmarkCount,
    publishedAt: article.publishedAt?.toISOString() ?? null,
    createdAt: article.createdAt.toISOString(),
    updatedAt: article.updatedAt.toISOString(),
    category: article.category,
    tags: article.tags.map((tag) => tag.tag),
    ordersCount: ordersAgg._count,
    revenueCents: ordersAgg._sum.sellerNetCents ?? 0,
    subscribersGranted: entitlementsAgg,
  };
}

export async function getBookStats(
  bookId: string,
  viewer: { userId: string; permissions: string[] },
): Promise<BookStats> {
  await assertBookOwner(bookId, viewer);

  const book = await prisma.book.findUnique({
    where: { id: bookId },
    include: {
      category: { select: { id: true, slug: true, name: true } },
      tags: { include: { tag: { select: { id: true, slug: true, name: true } } } },
      chapters: { select: { id: true, status: true } },
      product: { select: { id: true } },
    },
  });
  if (!book) throw notFound("Book not found");

  const [ordersAgg, entitlementsAgg] = await Promise.all([
    book.product
      ? prisma.order.aggregate({
          where: { productId: book.product.id, status: "PAID" },
          _sum: { sellerNetCents: true },
          _count: true,
        })
      : Promise.resolve({ _sum: { sellerNetCents: 0 }, _count: 0 }),
    prisma.entitlement.count({
      where: { targetType: "BOOK", targetId: bookId },
    }),
  ]);

  const publishedChapterCount = book.chapters.filter((c) => c.status === "PUBLISHED").length;

  return {
    id: book.id,
    title: book.title,
    slug: book.slug,
    status: book.status,
    access: book.access,
    priceCents: book.priceCents,
    currencyCode: book.currencyCode,
    wordCount: book.wordCount,
    pageCount: book.pageCount,
    viewCount: book.viewCount,
    likeCount: book.likeCount,
    commentCount: book.commentCount,
    ratingAvg: book.ratingAvg,
    ratingCount: book.ratingCount,
    publishedAt: book.publishedAt?.toISOString() ?? null,
    createdAt: book.createdAt.toISOString(),
    updatedAt: book.updatedAt.toISOString(),
    chapterCount: book.chapters.length,
    publishedChapterCount,
    ordersCount: ordersAgg._count,
    revenueCents: ordersAgg._sum.sellerNetCents ?? 0,
    subscribersGranted: entitlementsAgg,
    category: book.category,
    tags: book.tags.map((tag) => tag.tag),
  };
}