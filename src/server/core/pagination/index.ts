import type { Paginated, PaginatedMeta, PaginationQuery } from "@/types/api.types";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from "@/config/constants";

/** Convert a validated query into Prisma skip/take. */
export function getPagination(query: Partial<PaginationQuery>): {
  page: number;
  pageSize: number;
  skip: number;
  take: number;
} {
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(Math.max(1, query.pageSize ?? DEFAULT_PAGE_SIZE), MAX_PAGE_SIZE);
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

export function buildMeta(total: number, page: number, pageSize: number): PaginatedMeta {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  return {
    page,
    pageSize,
    total,
    totalPages,
    hasNext: page < totalPages,
    hasPrev: page > 1,
  };
}

/** Wrap Prisma [items, count] results into the standard paginated shape. */
export function paginatedResult<T>(
  items: T[],
  total: number,
  page: number,
  pageSize: number,
): Paginated<T> {
  return { items, meta: buildMeta(total, page, pageSize) };
}

// ----------------------------- Cursor pagination (feeds) -----------------------------

export interface Cursor {
  id: string;
  createdAt: string;
}

export function encodeCursor(cursor: { id: string; createdAt: Date | string }): string {
  const payload: Cursor = {
    id: cursor.id,
    createdAt:
      cursor.createdAt instanceof Date ? cursor.createdAt.toISOString() : cursor.createdAt,
  };
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

export function decodeCursor(value: string): Cursor | null {
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as Cursor;
    if (typeof parsed.id !== "string" || typeof parsed.createdAt !== "string") return null;
    if (Number.isNaN(new Date(parsed.createdAt).getTime())) return null;
    return parsed;
  } catch {
    return null;
  }
}