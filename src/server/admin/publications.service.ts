import { Prisma, ContentStatus, AccessTier } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { notFound } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import type { Paginated, PaginationQuery } from "@/types/api.types";

const logger = createLogger("admin:publications");

export interface AdminPublication {
  id: string;
  type: "ARTICLE" | "BOOK";
  title: string;
  slug: string;
  status: string;
  access: string;
  priceCents: number;
  currencyCode: string;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  wordCount: number;
  publishedAt: string | null;
  createdAt: string;
  author: { id: string; username: string; name: string | null; avatarUrl: string | null };
  category: { id: string; slug: string; name: string } | null;
}

export interface AdminPublicationsQuery extends PaginationQuery {
  type?: "ARTICLE" | "BOOK";
  status?: string;
  access?: string;
  q?: string;
  authorId?: string;
  categoryId?: string;
}

/** Narrow an arbitrary string to a ContentStatus, or undefined. */
function asContentStatus(value: string | undefined): ContentStatus | undefined {
  if (!value) return undefined;
  return (Object.values(ContentStatus) as string[]).includes(value)
    ? (value as ContentStatus)
    : undefined;
}

/** Narrow an arbitrary string to an AccessTier, or undefined. */
function asAccessTier(value: string | undefined): AccessTier | undefined {
  if (!value) return undefined;
  return (Object.values(AccessTier) as string[]).includes(value)
    ? (value as AccessTier)
    : undefined;
}

export async function listAdminPublications(
  query: AdminPublicationsQuery,
): Promise<Paginated<AdminPublication>> {
  const { page, pageSize, skip, take } = getPagination(query);

  const status = asContentStatus(query.status);
  const access = asAccessTier(query.access);

  const articleWhere: Prisma.ArticleWhereInput = {
    ...(status ? { status } : {}),
    ...(access ? { access } : {}),
    ...(query.authorId ? { authorId: query.authorId } : {}),
    ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    ...(query.q
      ? {
          OR: [
            { title: { contains: query.q, mode: "insensitive" as const } },
            { excerpt: { contains: query.q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const bookWhere: Prisma.BookWhereInput = {
    ...(status ? { status } : {}),
    ...(access ? { access } : {}),
    ...(query.authorId ? { authorId: query.authorId } : {}),
    ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    ...(query.q
      ? {
          OR: [
            { title: { contains: query.q, mode: "insensitive" as const } },
            { description: { contains: query.q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const onlyArticles = query.type === "ARTICLE";
  const onlyBooks = query.type === "BOOK";

  const [articles, articleCount, books, bookCount] = await Promise.all([
    onlyBooks
      ? Promise.resolve([])
      : prisma.article.findMany({
          where: articleWhere,
          skip: onlyArticles ? skip : 0,
          take: onlyArticles ? take : 1000,
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            title: true,
            slug: true,
            status: true,
            access: true,
            priceCents: true,
            currencyCode: true,
            viewCount: true,
            likeCount: true,
            commentCount: true,
            wordCount: true,
            publishedAt: true,
            createdAt: true,
            author: { select: { id: true, username: true, name: true, avatarUrl: true } },
            category: { select: { id: true, slug: true, name: true } },
          },
        }),
    onlyBooks ? Promise.resolve(0) : prisma.article.count({ where: articleWhere }),
    onlyArticles
      ? Promise.resolve([])
      : prisma.book.findMany({
          where: bookWhere,
          skip: onlyBooks ? skip : 0,
          take: onlyBooks ? take : 1000,
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            title: true,
            slug: true,
            status: true,
            access: true,
            priceCents: true,
            currencyCode: true,
            viewCount: true,
            likeCount: true,
            commentCount: true,
            wordCount: true,
            publishedAt: true,
            createdAt: true,
            author: { select: { id: true, username: true, name: true, avatarUrl: true } },
            category: { select: { id: true, slug: true, name: true } },
          },
        }),
    onlyArticles ? Promise.resolve(0) : prisma.book.count({ where: bookWhere }),
  ]);

  const combined: AdminPublication[] = [
    ...articles.map((a) => ({ ...a, type: "ARTICLE" as const })),
    ...books.map((b) => ({ ...b, type: "BOOK" as const })),
  ]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((row) => ({
      id: row.id,
      type: row.type,
      title: row.title,
      slug: row.slug,
      status: row.status,
      access: row.access,
      priceCents: row.priceCents,
      currencyCode: row.currencyCode,
      viewCount: row.viewCount,
      likeCount: row.likeCount,
      commentCount: row.commentCount,
      wordCount: row.wordCount,
      publishedAt: row.publishedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      author: row.author,
      category: row.category,
    }));

  const paginated = combined.slice(skip, skip + take);
  return paginatedResult(paginated, articleCount + bookCount, page, pageSize);
}

export async function adminUnpublish(
  type: "ARTICLE" | "BOOK",
  id: string,
  actorId: string,
  reason: string,
): Promise<void> {
  if (type === "ARTICLE") {
    const article = await prisma.article.findUnique({ where: { id } });
    if (!article) throw notFound("Article not found");
    await prisma.article.update({ where: { id }, data: { status: ContentStatus.UNPUBLISHED } });
  } else {
    const book = await prisma.book.findUnique({ where: { id } });
    if (!book) throw notFound("Book not found");
    await prisma.book.update({ where: { id }, data: { status: ContentStatus.UNPUBLISHED } });
  }

  await prisma.moderationAction.create({
    data: {
      moderatorId: actorId,
      action: "HIDE",
      targetType: type,
      targetId: id,
      reason,
    },
  });

  logger.info({ actor: actorId, type, id, reason }, "Admin unpublished content");
}

export async function adminRepublish(
  type: "ARTICLE" | "BOOK",
  id: string,
  actorId: string,
): Promise<void> {
  if (type === "ARTICLE") {
    await prisma.article.update({ where: { id }, data: { status: ContentStatus.PUBLISHED } });
  } else {
    await prisma.book.update({ where: { id }, data: { status: ContentStatus.PUBLISHED } });
  }

  await prisma.moderationAction.create({
    data: {
      moderatorId: actorId,
      action: "RESTORE",
      targetType: type,
      targetId: id,
    },
  });

  logger.info({ actor: actorId, type, id }, "Admin republished content");
}
