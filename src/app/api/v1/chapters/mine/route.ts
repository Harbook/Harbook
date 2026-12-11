import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { getPagination, paginatedResult } from "@/server/core/pagination";

const querySchema = paginationQuerySchema.extend({
  bookId: z.string().min(1).max(64).optional(),
  status: z.enum(["DRAFT", "PUBLISHED", "UNPUBLISHED"]).optional(),
});

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, querySchema);
    const { page, pageSize, skip, take } = getPagination(query);

    const where = {
      book: { authorId: auth!.userId },
      ...(query.bookId ? { bookId: query.bookId } : {}),
      ...(query.status ? { status: query.status } : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.chapter.findMany({
        where,
        skip,
        take,
        orderBy: [{ bookId: "asc" }, { orderIndex: "asc" }],
        include: {
          book: {
            select: {
              id: true,
              title: true,
              slug: true,
              status: true,
              _count: { select: { chapters: true } },
            },
          },
        },
      }),
      prisma.chapter.count({ where }),
    ]);

    const items = rows.map((chapter) => ({
      id: chapter.id,
      bookId: chapter.bookId,
      bookTitle: chapter.book.title,
      bookSlug: chapter.book.slug,
      bookStatus: chapter.book.status,
      totalChaptersInBook: chapter.book._count.chapters,
      orderIndex: chapter.orderIndex,
      title: chapter.title,
      slug: chapter.slug,
      status: chapter.status,
      isFreePreview: chapter.isFreePreview,
      wordCount: chapter.wordCount,
      publishedAt: chapter.publishedAt?.toISOString() ?? null,
      updatedAt: chapter.updatedAt.toISOString(),
    }));

    return paginated(items, paginatedResult(items, total, page, pageSize).meta);
  },
  { auth: true },
);
