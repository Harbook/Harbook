import { prisma } from "@/server/database/prisma";
import { badRequest, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import type { Paginated, PaginationQuery } from "@/types/api.types";

export type BookmarkTarget = "ARTICLE" | "BOOK" | "POST";

const TARGETS: BookmarkTarget[] = ["ARTICLE", "BOOK", "POST"];

export interface BookmarkItem {
  id: string;
  targetType: BookmarkTarget;
  targetId: string;
  title: string;
  slug: string | null;
  coverImageUrl: string | null;
  authorName: string | null;
  authorUsername: string | null;
  savedAt: string;
}

function assertTarget(value: string): BookmarkTarget {
  if (!TARGETS.includes(value as BookmarkTarget)) {
    throw badRequest("Unsupported bookmark target", { field: "targetType" });
  }
  return value as BookmarkTarget;
}

async function assertExists(targetType: BookmarkTarget, targetId: string): Promise<void> {
  const row =
    targetType === "ARTICLE"
      ? await prisma.article.findUnique({ where: { id: targetId }, select: { id: true } })
      : targetType === "BOOK"
        ? await prisma.book.findUnique({ where: { id: targetId }, select: { id: true } })
        : await prisma.post.findUnique({
            where: { id: targetId },
            select: { id: true, deletedAt: true },
          });

  if (!row || ("deletedAt" in row && row.deletedAt)) throw notFound("Target not found");
}

export async function isBookmarked(
  userId: string,
  targetType: BookmarkTarget,
  targetId: string,
): Promise<boolean> {
  const row = await prisma.bookmark.findUnique({
    where: { userId_targetType_targetId: { userId, targetType, targetId } },
    select: { id: true },
  });
  return row !== null;
}

export async function bookmark(
  userId: string,
  rawTargetType: string,
  targetId: string,
): Promise<{ bookmarked: true; created: boolean }> {
  const targetType = assertTarget(rawTargetType);
  await assertExists(targetType, targetId);

  const existing = await prisma.bookmark.findUnique({
    where: { userId_targetType_targetId: { userId, targetType, targetId } },
    select: { id: true },
  });
  if (existing) return { bookmarked: true, created: false };

  await prisma.bookmark.create({ data: { userId, targetType, targetId } });
  if (targetType === "ARTICLE") {
    await prisma.article.update({
      where: { id: targetId },
      data: { bookmarkCount: { increment: 1 } },
    });
  }
  return { bookmarked: true, created: true };
}

export async function unbookmark(
  userId: string,
  rawTargetType: string,
  targetId: string,
): Promise<{ bookmarked: false; removed: boolean }> {
  const targetType = assertTarget(rawTargetType);
  const result = await prisma.bookmark.deleteMany({ where: { userId, targetType, targetId } });
  if (result.count > 0 && targetType === "ARTICLE") {
    await prisma.article.update({
      where: { id: targetId },
      data: { bookmarkCount: { decrement: 1 } },
    });
    return { bookmarked: false, removed: true };
  }
  return { bookmarked: false, removed: result.count > 0 };
}

export async function bookmarkStatus(
  userId: string | null,
  rawTargetType: string,
  targetId: string,
): Promise<{ bookmarked: boolean }> {
  const targetType = assertTarget(rawTargetType);
  return { bookmarked: userId ? await isBookmarked(userId, targetType, targetId) : false };
}

export async function listBookmarks(
  userId: string,
  query: PaginationQuery & { targetType?: BookmarkTarget },
): Promise<Paginated<BookmarkItem>> {
  const { page, pageSize, skip, take } = getPagination(query);
  const where = { userId, ...(query.targetType ? { targetType: query.targetType } : {}) };

  const [rows, total] = await Promise.all([
    prisma.bookmark.findMany({ where, skip, take, orderBy: { createdAt: "desc" } }),
    prisma.bookmark.count({ where }),
  ]);

  const articleIds = rows.filter((r) => r.targetType === "ARTICLE").map((r) => r.targetId);
  const bookIds = rows.filter((r) => r.targetType === "BOOK").map((r) => r.targetId);

  const [articles, books] = await Promise.all([
    articleIds.length
      ? prisma.article.findMany({
          where: { id: { in: articleIds } },
          select: {
            id: true,
            title: true,
            slug: true,
            coverImageUrl: true,
            author: { select: { name: true, username: true } },
          },
        })
      : Promise.resolve([]),
    bookIds.length
      ? prisma.book.findMany({
          where: { id: { in: bookIds } },
          select: {
            id: true,
            title: true,
            slug: true,
            coverImageUrl: true,
            author: { select: { name: true, username: true } },
          },
        })
      : Promise.resolve([]),
  ]);

  const articleMap = new Map(articles.map((a) => [a.id, a]));
  const bookMap = new Map(books.map((b) => [b.id, b]));

  const items: BookmarkItem[] = rows
    .map((row): BookmarkItem | null => {
      if (row.targetType === "POST") {
        return {
          id: row.id,
          targetType: "POST",
          targetId: row.targetId,
          title: "Feed post",
          slug: null,
          coverImageUrl: null,
          authorName: null,
          authorUsername: null,
          savedAt: row.createdAt.toISOString(),
        };
      }

      const source =
        row.targetType === "ARTICLE" ? articleMap.get(row.targetId) : bookMap.get(row.targetId);

      if (!source) return null;

      return {
        id: row.id,
        targetType: row.targetType as BookmarkTarget,
        targetId: row.targetId,
        title: source.title,
        slug: source.slug,
        coverImageUrl: source.coverImageUrl,
        authorName: source.author.name,
        authorUsername: source.author.username,
        savedAt: row.createdAt.toISOString(),
      };
    })
    .filter((item): item is BookmarkItem => item !== null);

  return paginatedResult(items, total, page, pageSize);
}
