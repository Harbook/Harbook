import type { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { getPagination, paginatedResult } from "@/server/core/pagination";

const querySchema = paginationQuerySchema.extend({
  type: z.enum(["ARTICLE", "BOOK"]).optional(),
  q: z.string().trim().max(120).optional(),
});

interface ProgressMetadata {
  percentComplete?: number;
  lastChapterId?: string;
}

/**
 * Safely extracts reading progress from Prisma JSON metadata.
 */
function readProgressMetadata(value: Prisma.JsonValue): ProgressMetadata {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    return {};
  }

  const metadata = value as Prisma.JsonObject;

  return {
    ...(typeof metadata.percentComplete === "number"
      ? { percentComplete: metadata.percentComplete }
      : {}),
    ...(typeof metadata.lastChapterId === "string"
      ? { lastChapterId: metadata.lastChapterId }
      : {}),
  };
}

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, querySchema);
    const { page, pageSize, skip, take } = getPagination(query);

    const where = {
      userId: auth!.userId,
      revokedAt: null,
      OR: [
        { expiresAt: null },
        { expiresAt: { gt: new Date() } },
      ],
      ...(query.type ? { targetType: query.type } : {}),
    };

    // Fetch user entitlements and total count.
    const [rows, total] = await Promise.all([
      prisma.entitlement.findMany({
        where,
        skip,
        take,
        orderBy: { grantedAt: "desc" },
        include: {
          order: {
            select: {
              number: true,
              paidAt: true,
            },
          },
          subscription: {
            select: {
              id: true,
              plan: {
                select: {
                  name: true,
                },
              },
            },
          },
        },
      }),

      prisma.entitlement.count({ where }),
    ]);

    // Separate IDs by content type.
    // Entitlement uses targetType + targetId, not direct Article/Book relations.
    const articleIds = rows
      .filter((row) => row.targetType === "ARTICLE")
      .map((row) => row.targetId);

    const bookIds = rows
      .filter((row) => row.targetType === "BOOK")
      .map((row) => row.targetId);

    // Fetch content and reading progress independently.
    const [articles, books, progressRows] = await Promise.all([
      articleIds.length > 0
        ? prisma.article.findMany({
            where: {
              id: { in: articleIds },
            },
            select: {
              id: true,
              slug: true,
              title: true,
              coverImageUrl: true,
              wordCount: true,
              author: {
                select: {
                  username: true,
                  name: true,
                  avatarUrl: true,
                },
              },
            },
          })
        : Promise.resolve([]),

      bookIds.length > 0
        ? prisma.book.findMany({
            where: {
              id: { in: bookIds },
            },
            select: {
              id: true,
              slug: true,
              title: true,
              coverImageUrl: true,
              wordCount: true,
              author: {
                select: {
                  username: true,
                  name: true,
                  avatarUrl: true,
                },
              },
              _count: {
                select: {
                  chapters: {
                    where: { status: "PUBLISHED" },
                  },
                },
              },
            },
          })
        : Promise.resolve([]),

      bookIds.length > 0
        ? prisma.pageView.findMany({
            where: {
              userId: auth!.userId,
              targetType: "BOOK",
              targetId: { in: bookIds },
            },
            select: {
              targetId: true,
              metadata: true,
            },
          })
        : Promise.resolve([]),
    ]);

    // Build lookup maps for efficient O(1) access.
    const articleMap = new Map(
      articles.map((article) => [article.id, article]),
    );

    const bookMap = new Map(
      books.map((book) => [book.id, book]),
    );

    const progressMap = new Map<string, ProgressMetadata>(
      progressRows.map((row) => [
        row.targetId,
        readProgressMetadata(row.metadata),
      ]),
    );

    // Convert entitlements to API response items.
    const items = rows
      .map((row) => {
        const source =
          row.source === "PURCHASE"
            ? "purchased"
            : row.source === "SUBSCRIPTION"
              ? "subscription"
              : row.source === "FREE"
                ? "free"
                : "granted";

        if (row.targetType === "ARTICLE") {
          const article = articleMap.get(row.targetId);

          if (!article) return null;

          if (query.q) {
            const q = query.q.toLowerCase();

            const matches =
              article.title.toLowerCase().includes(q) ||
              article.author.username.toLowerCase().includes(q) ||
              (article.author.name ?? "").toLowerCase().includes(q);

            if (!matches) return null;
          }

          return {
            id: row.id,
            type: row.targetType,
            targetType: row.targetType,
            targetId: row.targetId,
            downloadable: true,
            downloadFormats: ["PDF", "EPUB", "DOCX"],
            title: article.title,
            slug: article.slug,
            coverImageUrl: article.coverImageUrl,
            wordCount: article.wordCount,
            authorName: article.author.name,
            authorUsername: article.author.username,
            authorAvatar: article.author.avatarUrl,
            source,
            orderNumber: row.order?.number ?? null,
            planName: row.subscription?.plan.name ?? null,
            grantedAt: row.grantedAt.toISOString(),
            chapterCount: null,
            progress: null,
          };
        }

        if (row.targetType === "BOOK") {
          const book = bookMap.get(row.targetId);

          if (!book) return null;

          if (query.q) {
            const q = query.q.toLowerCase();

            const matches =
              book.title.toLowerCase().includes(q) ||
              book.author.username.toLowerCase().includes(q) ||
              (book.author.name ?? "").toLowerCase().includes(q);

            if (!matches) return null;
          }

          const progress = progressMap.get(row.targetId) ?? null;

          return {
            id: row.id,
            type: row.targetType,
            targetType: row.targetType,
            targetId: row.targetId,
            downloadable: true,
            downloadFormats: ["PDF", "EPUB", "DOCX"],
            title: book.title,
            slug: book.slug,
            coverImageUrl: book.coverImageUrl,
            wordCount: book.wordCount,
            authorName: book.author.name,
            authorUsername: book.author.username,
            authorAvatar: book.author.avatarUrl,
            source,
            orderNumber: row.order?.number ?? null,
            planName: row.subscription?.plan.name ?? null,
            grantedAt: row.grantedAt.toISOString(),
            chapterCount: book._count.chapters,
            progress: progress
              ? {
                  percent: progress.percentComplete ?? 0,
                  lastChapterId: progress.lastChapterId ?? null,
                }
              : null,
          };
        }

        return null;
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return paginated(
      items,
      paginatedResult(items, total, page, pageSize).meta,
    );
  },
  { auth: true },
);