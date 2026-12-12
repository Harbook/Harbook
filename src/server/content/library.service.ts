import { prisma } from "@/server/database/prisma";
import { notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import type { Paginated, PaginationQuery } from "@/types/api.types";

export interface LibraryItem {
  id: string;
  targetType: "ARTICLE" | "BOOK";
  targetId: string;
  slug: string;
  title: string;
  coverImageUrl: string | null;
  excerpt: string | null;
  authorName: string | null;
  authorUsername: string;
  authorAvatar: string | null;
  access: "FREE" | "PAID" | "SUBSCRIBERS";
  priceCents: number;
  currencyCode: string;
  progress: {
    totalChapters?: number;
    readChapters?: number;
  } | null;
  purchasedAt: string;
}

export interface LibraryQuery extends PaginationQuery {
  q?: string;
  targetType?: "ARTICLE" | "BOOK";
  /** Resolve a single entitlement without scanning the whole library. */
  entitlementId?: string;
}

export async function listLibrary(
  userId: string,
  query: LibraryQuery,
): Promise<Paginated<LibraryItem>> {
  const { page, pageSize, skip, take } = getPagination(query);

  const where = {
    userId,
    revokedAt: null,
    OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    ...(query.targetType ? { targetType: query.targetType } : {}),
    ...(query.entitlementId ? { id: query.entitlementId } : {}),
  };

  const entitlements = await prisma.entitlement.findMany({
    where,
    skip,
    take,
    orderBy: { grantedAt: "desc" },
  });

  const total = await prisma.entitlement.count({ where });

  const articles = await prisma.article.findMany({
    where: {
      id: { in: entitlements.filter((e) => e.targetType === "ARTICLE").map((e) => e.targetId) },
    },
    select: {
      id: true,
      slug: true,
      title: true,
      excerpt: true,
      coverImageUrl: true,
      access: true,
      priceCents: true,
      currencyCode: true,
      // Denormalised scalar column; no relation count needed here.
      commentCount: true,
      author: { select: { name: true, username: true, avatarUrl: true } },
    },
  });

  const books = await prisma.book.findMany({
    where: {
      id: { in: entitlements.filter((e) => e.targetType === "BOOK").map((e) => e.targetId) },
    },
    select: {
      id: true,
      slug: true,
      title: true,
      description: true,
      coverImageUrl: true,
      access: true,
      priceCents: true,
      currencyCode: true,
      author: { select: { name: true, username: true, avatarUrl: true } },
      chapters: { select: { id: true, status: true, isFreePreview: true } },
    },
  });

  const articleMap = new Map(articles.map((a) => [a.id, a] as const));
  const bookMap = new Map(books.map((b) => [b.id, b] as const));

  // Read progress (stored via PageView for now; falls back to 0).
  const readChapterIds = await prisma.pageView.findMany({
    where: {
      userId,
      targetType: "CHAPTER",
    },
    select: { targetId: true },
  });
  const readChapters = new Set(readChapterIds.map((r) => r.targetId));

  const items: LibraryItem[] = entitlements
    .map((ent): LibraryItem | null => {
      if (ent.targetType === "ARTICLE") {
        const article = articleMap.get(ent.targetId);
        if (!article) return null;
        return {
          id: ent.id,
          targetType: "ARTICLE",
          targetId: article.id,
          slug: article.slug,
          title: article.title,
          coverImageUrl: article.coverImageUrl,
          excerpt: article.excerpt,
          authorName: article.author.name,
          authorUsername: article.author.username,
          authorAvatar: article.author.avatarUrl,
          access: article.access,
          priceCents: article.priceCents,
          currencyCode: article.currencyCode,
          progress: null,
          purchasedAt: ent.grantedAt.toISOString(),
        };
      }

      const book = bookMap.get(ent.targetId);
      if (!book) return null;
      const publishedChapters = book.chapters.filter((c) => c.status === "PUBLISHED");
      const readCount = publishedChapters.filter((c) => readChapters.has(c.id)).length;
      return {
        id: ent.id,
        targetType: "BOOK",
        targetId: book.id,
        slug: book.slug,
        title: book.title,
        coverImageUrl: book.coverImageUrl,
        excerpt: book.description,
        authorName: book.author.name,
        authorUsername: book.author.username,
        authorAvatar: book.author.avatarUrl,
        access: book.access,
        priceCents: book.priceCents,
        currencyCode: book.currencyCode,
        progress: {
          totalChapters: publishedChapters.length,
          readChapters: readCount,
        },
        purchasedAt: ent.grantedAt.toISOString(),
      };
    })
    .filter((item): item is LibraryItem => item !== null);

  // Search filter applied after DB query (library is per-user and small).
  const filtered = query.q
    ? items.filter((item) => item.title.toLowerCase().includes(query.q!.toLowerCase()))
    : items;

  return paginatedResult(filtered, total, page, pageSize);
}

export async function getLibraryItem(userId: string, entitlementId: string): Promise<LibraryItem> {
  // getPagination clamps pageSize to MAX_PAGE_SIZE, so scanning page 1 with an
  // oversized pageSize silently missed entitlements beyond the first page.
  const result = await listLibrary(userId, { page: 1, pageSize: 1, entitlementId });
  const item = result.items[0];
  if (!item) throw notFound("Library item not found");
  return item;
}
