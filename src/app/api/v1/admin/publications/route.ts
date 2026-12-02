import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { getPagination, paginatedResult } from "@/server/core/pagination";

const querySchema = paginationQuerySchema.extend({
  type: z.enum(["ARTICLE", "BOOK"]).optional(),
  status: z.enum(["DRAFT", "PUBLISHED", "UNPUBLISHED", "ARCHIVED"]).optional(),
  access: z.enum(["FREE", "PAID", "SUBSCRIBERS"]).optional(),
  q: z.string().trim().max(120).optional(),
  authorId: z.string().min(1).max(64).optional(),
  sort: z.enum(["recent", "oldest", "popular", "title"]).default("recent"),
});

export const GET = withApi(
  async (req: NextRequest) => {
    const query = parseQuery(req, querySchema);
    const { page, pageSize, skip, take } = getPagination(query);
    // `parseQuery` returns the inferred type (sort is still optional), so
    // normalise to a concrete value before passing it to `orderByFor`.
    const sort = query.sort ?? "recent";

    const articles =
      query.type === "BOOK"
        ? { rows: [], total: 0 }
        : await (async () => {
            const where = {
              ...(query.status ? { status: query.status } : {}),
              ...(query.access ? { access: query.access } : {}),
              ...(query.authorId ? { authorId: query.authorId } : {}),
              ...(query.q
                ? {
                    OR: [
                      { title: { contains: query.q, mode: "insensitive" as const } },
                      { excerpt: { contains: query.q, mode: "insensitive" as const } },
                    ],
                  }
                : {}),
            };
            const [rows, total] = await Promise.all([
              prisma.article.findMany({
                where,
                skip: query.type === "ARTICLE" ? skip : 0,
                take: query.type === "ARTICLE" ? take : 1000,
                orderBy: orderByFor(sort, "article"),
                include: {
                  author: { select: { id: true, username: true, name: true, avatarUrl: true } },
                  category: { select: { id: true, slug: true, name: true } },
                },
              }),
              prisma.article.count({ where }),
            ]);
            return {
              rows: rows.map((row) => ({ ...row, type: "ARTICLE" as const })),
              total,
            };
          })();

    const books =
      query.type === "ARTICLE"
        ? { rows: [], total: 0 }
        : await (async () => {
            const where = {
              ...(query.status ? { status: query.status } : {}),
              ...(query.access ? { access: query.access } : {}),
              ...(query.authorId ? { authorId: query.authorId } : {}),
              ...(query.q
                ? {
                    OR: [
                      { title: { contains: query.q, mode: "insensitive" as const } },
                      { description: { contains: query.q, mode: "insensitive" as const } },
                    ],
                  }
                : {}),
            };
            const [rows, total] = await Promise.all([
              prisma.book.findMany({
                where,
                skip: query.type === "BOOK" ? skip : 0,
                take: query.type === "BOOK" ? take : 1000,
                orderBy: orderByFor(sort, "book"),
                include: {
                  author: { select: { id: true, username: true, name: true, avatarUrl: true } },
                  category: { select: { id: true, slug: true, name: true } },
                },
              }),
              prisma.book.count({ where }),
            ]);
            return {
              rows: rows.map((row) => ({ ...row, type: "BOOK" as const })),
              total,
            };
          })();

    const combined = [...articles.rows, ...books.rows]
      .sort((a, b) => {
        const at = new Date(a.createdAt).getTime();
        const bt = new Date(b.createdAt).getTime();
        return sort === "oldest" ? at - bt : bt - at;
      })
      .slice(skip, skip + take);

    const total = articles.total + books.total;

    const items = combined.map((row) => ({
      id: row.id,
      type: row.type,
      title: row.title,
      slug: row.slug,
      status: row.status,
      access: row.access,
      priceCents: row.priceCents,
      currencyCode: row.currencyCode,
      viewCount: row.viewCount,
      wordCount: row.wordCount,
      publishedAt: row.publishedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      author: row.author,
      category: row.category,
    }));

    return paginated(items, paginatedResult(items, total, page, pageSize).meta);
  },
  { auth: true, permissions: ["admin:content"] },
);

function orderByFor(
  sort: "recent" | "oldest" | "popular" | "title",
  kind: "article" | "book",
) {
  if (kind === "article") {
    switch (sort) {
      case "oldest":
        return { createdAt: "asc" as const };
      case "popular":
        return { viewCount: "desc" as const };
      case "title":
        return { title: "asc" as const };
      default:
        return { createdAt: "desc" as const };
    }
  }
  switch (sort) {
    case "oldest":
      return { createdAt: "asc" as const };
    case "popular":
      return { viewCount: "desc" as const };
    case "title":
      return { title: "asc" as const };
    default:
      return { createdAt: "desc" as const };
  }
}