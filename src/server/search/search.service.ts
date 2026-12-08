import { prisma } from "@/server/database/prisma";
import { getPagination } from "@/server/core/pagination";
import type { PaginationQuery } from "@/types/api.types";

export type SearchScope = "all" | "articles" | "books" | "authors" | "products";

export interface SearchResult<T> {
  items: T[];
  total: number;
  page: number;
  totalPages: number;
}

export interface SearchQuery extends PaginationQuery {
  q: string;
  scope?: SearchScope;
}

export interface ArticleSearchResult {
  id: string;
  type: "ARTICLE";
  title: string;
  slug: string;
  excerpt: string | null;
  coverImageUrl: string | null;
  authorName: string | null;
  authorUsername: string;
  authorAvatar: string | null;
  viewCount: number;
  likeCount: number;
  publishedAt: string;
}

export interface BookSearchResult {
  id: string;
  type: "BOOK";
  title: string;
  slug: string;
  description: string | null;
  coverImageUrl: string | null;
  authorName: string | null;
  authorUsername: string;
  authorAvatar: string | null;
  viewCount: number;
  chapterCount: number;
  publishedAt: string;
}

export interface AuthorSearchResult {
  id: string;
  type: "AUTHOR";
  username: string;
  name: string | null;
  avatarUrl: string | null;
  bio: string | null;
  articleCount: number;
  bookCount: number;
  followerCount: number;
}

export interface ProductSearchResult {
  id: string;
  type: "PRODUCT";
  title: string;
  slug: string;
  description: string | null;
  coverImageUrl: string | null;
  priceCents: number;
  currencyCode: string;
  targetType: "ARTICLE" | "BOOK";
  targetSlug: string;
  salesCount: number;
}

export type SearchItem =
  ArticleSearchResult | BookSearchResult | AuthorSearchResult | ProductSearchResult;

export interface SearchResponse {
  query: string;
  scope: SearchScope;
  articles: SearchResult<ArticleSearchResult> | null;
  books: SearchResult<BookSearchResult> | null;
  authors: SearchResult<AuthorSearchResult> | null;
  products: SearchResult<ProductSearchResult> | null;
  combined: SearchItem[];
  totalAcross: number;
}

// Helper to build SearchResult shape (total/page/totalPages) directly.
function toSearchResult<T>(
  items: T[],
  total: number,
  page: number,
  pageSize: number,
): SearchResult<T> {
  const totalPages = pageSize > 0 ? Math.ceil(total / pageSize) : 0;
  return { items, total, page, totalPages };
}

async function searchArticles(
  q: string,
  query: PaginationQuery,
): Promise<SearchResult<ArticleSearchResult>> {
  const { page, pageSize, skip, take } = getPagination(query);

  const where = {
    status: "PUBLISHED" as const,
    OR: [
      { title: { contains: q, mode: "insensitive" as const } },
      { excerpt: { contains: q, mode: "insensitive" as const } },
      { contentText: { contains: q, mode: "insensitive" as const } },
      { tags: { some: { tag: { name: { contains: q, mode: "insensitive" as const } } } } },
    ],
  };

  const [rows, total] = await Promise.all([
    prisma.article.findMany({
      where,
      skip,
      take,
      orderBy: { publishedAt: "desc" },
      include: {
        author: { select: { username: true, name: true, avatarUrl: true } },
      },
    }),
    prisma.article.count({ where }),
  ]);

  const items: ArticleSearchResult[] = rows.map((article) => ({
    id: article.id,
    type: "ARTICLE",
    title: article.title,
    slug: article.slug,
    excerpt: article.excerpt,
    coverImageUrl: article.coverImageUrl,
    authorName: article.author.name,
    authorUsername: article.author.username,
    authorAvatar: article.author.avatarUrl,
    viewCount: article.viewCount,
    likeCount: article.likeCount,
    publishedAt: article.publishedAt!.toISOString(),
  }));

  return toSearchResult(items, total, page, pageSize);
}

async function searchBooks(
  q: string,
  query: PaginationQuery,
): Promise<SearchResult<BookSearchResult>> {
  const { page, pageSize, skip, take } = getPagination(query);

  const where = {
    status: "PUBLISHED" as const,
    OR: [
      { title: { contains: q, mode: "insensitive" as const } },
      { subtitle: { contains: q, mode: "insensitive" as const } },
      { description: { contains: q, mode: "insensitive" as const } },
      { tags: { some: { tag: { name: { contains: q, mode: "insensitive" as const } } } } },
    ],
  };

  const [rows, total] = await Promise.all([
    prisma.book.findMany({
      where,
      skip,
      take,
      orderBy: { publishedAt: "desc" },
      include: {
        author: { select: { username: true, name: true, avatarUrl: true } },
        _count: { select: { chapters: { where: { status: "PUBLISHED" } } } },
      },
    }),
    prisma.book.count({ where }),
  ]);

  const items: BookSearchResult[] = rows.map((book) => ({
    id: book.id,
    type: "BOOK",
    title: book.title,
    slug: book.slug,
    description: book.description,
    coverImageUrl: book.coverImageUrl,
    authorName: book.author.name,
    authorUsername: book.author.username,
    authorAvatar: book.author.avatarUrl,
    viewCount: book.viewCount,
    chapterCount: book._count.chapters,
    publishedAt: book.publishedAt!.toISOString(),
  }));

  return toSearchResult(items, total, page, pageSize);
}

async function searchAuthors(
  q: string,
  query: PaginationQuery,
): Promise<SearchResult<AuthorSearchResult>> {
  const { page, pageSize, skip, take } = getPagination(query);

  const where = {
    status: "ACTIVE" as const,
    OR: [
      { username: { contains: q, mode: "insensitive" as const } },
      { name: { contains: q, mode: "insensitive" as const } },
      { bio: { contains: q, mode: "insensitive" as const } },
    ],
  };

  const [rows, total] = await Promise.all([
    prisma.user.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: "desc" },
      include: {
        _count: {
          select: {
            articles: { where: { status: "PUBLISHED" } },
            books: { where: { status: "PUBLISHED" } },
            followers: true,
          },
        },
      },
    }),
    prisma.user.count({ where }),
  ]);

  const items: AuthorSearchResult[] = rows.map((user) => ({
    id: user.id,
    type: "AUTHOR",
    username: user.username,
    name: user.name,
    avatarUrl: user.avatarUrl,
    bio: user.bio,
    articleCount: user._count.articles,
    bookCount: user._count.books,
    followerCount: user._count.followers,
  }));

  return toSearchResult(items, total, page, pageSize);
}

async function searchProducts(
  q: string,
  query: PaginationQuery,
): Promise<SearchResult<ProductSearchResult>> {
  const { page, pageSize, skip, take } = getPagination(query);

  const where = {
    status: "ACTIVE" as const,
    OR: [
      { title: { contains: q, mode: "insensitive" as const } },
      { description: { contains: q, mode: "insensitive" as const } },
    ],
  };

  const [rows, total] = await Promise.all([
    prisma.product.findMany({
      where,
      skip,
      take,
      orderBy: { salesCount: "desc" },
      include: {
        article: { select: { slug: true } },
        book: { select: { slug: true } },
      },
    }),
    prisma.product.count({ where }),
  ]);

  const items: ProductSearchResult[] = rows.map((product) => ({
    id: product.id,
    type: "PRODUCT",
    title: product.title,
    slug: product.slug,
    description: product.description,
    coverImageUrl: product.coverImageUrl,
    priceCents: product.priceCents,
    currencyCode: product.currencyCode,
    targetType: product.articleId ? "ARTICLE" : "BOOK",
    targetSlug: product.article?.slug ?? product.book?.slug ?? "",
    salesCount: product.salesCount,
  }));

  return toSearchResult(items, total, page, pageSize);
}

export async function search(
  input: SearchQuery,
  // viewerId: string | null,
): Promise<SearchResponse> {
  const scope = input.scope ?? "all";
  const baseQuery = { page: input.page ?? 1, pageSize: input.pageSize ?? 12 };

  const [articles, books, authors, products] = await Promise.all([
    scope === "all" || scope === "articles"
      ? searchArticles(input.q, baseQuery)
      : Promise.resolve(null),
    scope === "all" || scope === "books" ? searchBooks(input.q, baseQuery) : Promise.resolve(null),
    scope === "all" || scope === "authors"
      ? searchAuthors(input.q, baseQuery)
      : Promise.resolve(null),
    scope === "all" || scope === "products"
      ? searchProducts(input.q, baseQuery)
      : Promise.resolve(null),
  ]);

  const combined: SearchItem[] = [
    ...(articles?.items ?? []),
    ...(books?.items ?? []),
    ...(authors?.items ?? []),
    ...(products?.items ?? []),
  ];

  const totalAcross =
    (articles?.total ?? 0) + (books?.total ?? 0) + (authors?.total ?? 0) + (products?.total ?? 0);

  return {
    query: input.q,
    scope,
    articles,
    books,
    authors,
    products,
    combined,
    totalAcross,
  };
}
