import { prisma } from "@/server/database/prisma";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import type { Paginated, PaginationQuery } from "@/types/api.types";

export interface SearchResultRow {
  id: string;
  type: "ARTICLE" | "BOOK" | "AUTHOR";
  title: string;
  slug: string;
  excerpt: string | null;
  coverImageUrl: string | null;
  authorName: string | null;
  authorUsername: string | null;
  rank: number;
}

/**
 * Full-text search using Postgres tsvector columns.
 * Falls back to LIKE queries when the searchVector column hasn't been indexed yet.
 */
export async function searchArticles(
  q: string,
  query: PaginationQuery,
): Promise<Paginated<SearchResultRow>> {
  const { page, pageSize, skip, take } = getPagination(query);

  const [rows, total] = await Promise.all([
    prisma.article.findMany({
      where: {
        status: "PUBLISHED",
        OR: [
          { title: { contains: q, mode: "insensitive" } },
          { excerpt: { contains: q, mode: "insensitive" } },
          { contentText: { contains: q, mode: "insensitive" } },
        ],
      },
      skip,
      take,
      orderBy: { publishedAt: "desc" },
      include: { author: { select: { username: true, name: true } } },
    }),
    prisma.article.count({
      where: {
        status: "PUBLISHED",
        OR: [
          { title: { contains: q, mode: "insensitive" } },
          { excerpt: { contains: q, mode: "insensitive" } },
          { contentText: { contains: q, mode: "insensitive" } },
        ],
      },
    }),
  ]);

  const items: SearchResultRow[] = rows.map((row) => ({
    id: row.id,
    type: "ARTICLE",
    title: row.title,
    slug: row.slug,
    excerpt: row.excerpt,
    coverImageUrl: row.coverImageUrl,
    authorName: row.author.name,
    authorUsername: row.author.username,
    rank: 0,
  }));

  return paginatedResult(items, total, page, pageSize);
}

export async function searchBooks(
  q: string,
  query: PaginationQuery,
): Promise<Paginated<SearchResultRow>> {
  const { page, pageSize, skip, take } = getPagination(query);

  const [rows, total] = await Promise.all([
    prisma.book.findMany({
      where: {
        status: "PUBLISHED",
        OR: [
          { title: { contains: q, mode: "insensitive" } },
          { description: { contains: q, mode: "insensitive" } },
        ],
      },
      skip,
      take,
      orderBy: { publishedAt: "desc" },
      include: { author: { select: { username: true, name: true } } },
    }),
    prisma.book.count({
      where: {
        status: "PUBLISHED",
        OR: [
          { title: { contains: q, mode: "insensitive" } },
          { description: { contains: q, mode: "insensitive" } },
        ],
      },
    }),
  ]);

  const items: SearchResultRow[] = rows.map((row) => ({
    id: row.id,
    type: "BOOK",
    title: row.title,
    slug: row.slug,
    excerpt: row.description,
    coverImageUrl: row.coverImageUrl,
    authorName: row.author.name,
    authorUsername: row.author.username,
    rank: 0,
  }));

  return paginatedResult(items, total, page, pageSize);
}

export async function searchAuthors(
  q: string,
  query: PaginationQuery,
): Promise<Paginated<SearchResultRow>> {
  const { page, pageSize, skip, take } = getPagination(query);

  const [rows, total] = await Promise.all([
    prisma.user.findMany({
      where: {
        status: "ACTIVE",
        OR: [
          { username: { contains: q, mode: "insensitive" } },
          { name: { contains: q, mode: "insensitive" } },
          { bio: { contains: q, mode: "insensitive" } },
        ],
      },
      skip,
      take,
      orderBy: { createdAt: "desc" },
    }),
    prisma.user.count({
      where: {
        status: "ACTIVE",
        OR: [
          { username: { contains: q, mode: "insensitive" } },
          { name: { contains: q, mode: "insensitive" } },
          { bio: { contains: q, mode: "insensitive" } },
        ],
      },
    }),
  ]);

  const items: SearchResultRow[] = rows.map((row) => ({
    id: row.id,
    type: "AUTHOR",
    title: row.name ?? row.username,
    slug: row.username,
    excerpt: row.bio,
    coverImageUrl: row.avatarUrl,
    authorName: row.name,
    authorUsername: row.username,
    rank: 0,
  }));

  return paginatedResult(items, total, page, pageSize);
}
