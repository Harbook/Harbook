import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import {
  contentRepository,
  type ArticleRecord,
  type BookRecord,
} from "@/server/content/content.repository";
import type {
  CreateArticleInput,
  CreateBookInput,
  CreateCategoryInput,
  ListContentQuery,
  UpdateArticleInput,
  UpdateBookInput,
  UpdateCategoryInput,
} from "@/server/content/content.schema";
import { badRequest, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { hasPermission } from "@/config/permissions";
import { generateSlug } from "@/lib/utils";
import { readingTimeMinutes } from "@/lib/format";
import { truncate } from "@/lib/utils";
import type { Paginated } from "@/types/api.types";

export interface ViewerContext {
  userId: string | null;
  permissions: string[];
}

export interface AuthorSummary {
  id: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
}

export interface ArticleCard {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  coverImageUrl: string | null;
  status: string;
  access: string;
  priceCents: number;
  currencyCode: string;
  wordCount: number;
  readingMinutes: number;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  author: AuthorSummary;
  category: { id: string; slug: string; name: string } | null;
  tags: Array<{ id: string; slug: string; name: string }>;
}

export interface BookCard extends Omit<ArticleCard, "excerpt" | "readingMinutes"> {
  subtitle: string | null;
  description: string | null;
  language: string;
  isbn: string | null;
  pageCount: number | null;
  ratingAvg: number;
  ratingCount: number;
  chapterCount: number;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function flattenTags(tags: Array<{ tag: { id: string; slug: string; name: string } }>) {
  return tags.map(({ tag }) => tag);
}

export function mapArticleCard(record: ArticleRecord): ArticleCard {
  return {
    id: record.id,
    slug: record.slug,
    title: record.title,
    excerpt: record.excerpt,
    coverImageUrl: record.coverImageUrl,
    status: record.status,
    access: record.access,
    priceCents: record.priceCents,
    currencyCode: record.currencyCode,
    wordCount: record.wordCount,
    readingMinutes: record.readingMinutes,
    viewCount: record.viewCount,
    likeCount: record.likeCount,
    commentCount: record.commentCount,
    publishedAt: record.publishedAt?.toISOString() ?? null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    author: record.author,
    category: record.category,
    tags: flattenTags(record.tags),
  };
}

export function mapBookCard(record: BookRecord): BookCard {
  return {
    id: record.id,
    slug: record.slug,
    title: record.title,
    subtitle: record.subtitle,
    description: record.description,
    coverImageUrl: record.coverImageUrl,
    status: record.status,
    access: record.access,
    priceCents: record.priceCents,
    currencyCode: record.currencyCode,
    wordCount: record.wordCount,
    viewCount: record.viewCount,
    likeCount: record.likeCount,
    commentCount: record.commentCount,
    publishedAt: record.publishedAt?.toISOString() ?? null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    author: record.author,
    category: record.category,
    tags: flattenTags(record.tags),
    language: record.language,
    isbn: record.isbn,
    pageCount: record.pageCount,
    ratingAvg: record.ratingAvg,
    ratingCount: record.ratingCount,
    chapterCount: record.chapters.length,
  };
}

export function canManage(viewer: ViewerContext, authorId: string): boolean {
  if (!viewer.userId) return false;
  return viewer.userId === authorId || hasPermission(viewer.permissions, "admin:content");
}

function assertManageable(viewer: ViewerContext, authorId: string): void {
  if (!canManage(viewer, authorId)) throw forbidden();
}

async function resolveCurrency(code?: string): Promise<string> {
  if (code) {
    const currency = await contentRepository.findActiveCurrency(code);
    if (!currency) throw badRequest(`Currency ${code} is not enabled`, { field: "currencyCode" });
    return currency.code;
  }
  const fallback = await contentRepository.findDefaultCurrency();
  if (!fallback) throw badRequest("No default currency configured");
  return fallback.code;
}

async function assertCategory(categoryId?: string | null): Promise<void> {
  if (!categoryId) return;
  const category = await contentRepository.findCategoryById(categoryId);
  if (!category || !category.isActive)
    throw badRequest("Invalid category", { field: "categoryId" });
}

function assertPricing(access: string, priceCents: number): void {
  if (access === "PAID" && priceCents <= 0) {
    throw badRequest("Paid content requires a price above zero", { field: "priceCents" });
  }
}

/**
 * CHANGE (access-control): the leak this fixes.
 *
 * `Chapter.isFreePreview` is a stored flag the author sets in the editor. When
 * a book moves from FREE to PAID (or SUBSCRIBERS), every chapter that was a
 * free preview stays a free preview — so `getReadableBook` computes
 * `locked: !(allowed || isFreePreview)` as `false`, the reader page takes the
 * unlocked branch, and the full text renders with no BuyButton at all.
 *
 * The rule we enforce: at most ONE preview chapter survives a move to paid,
 * and it must be the first published chapter. Everything after it is locked.
 * Moving back to FREE clears the flags so the whole work opens up again.
 */
async function syncPreviewChapters(
  bookId: string,
  previousAccess: string,
  nextAccess: string,
): Promise<void> {
  if (previousAccess === nextAccess) return;

  const wasFree = previousAccess === "FREE";
  const nowFree = nextAccess === "FREE";

  if (wasFree && !nowFree) {
    // FREE → PAID/SUBSCRIBERS: keep only the first published chapter as preview.
    const first = await prisma.chapter.findFirst({
      where: { bookId, status: "PUBLISHED" },
      orderBy: { orderIndex: "asc" },
      select: { id: true },
    });
    await prisma.chapter.updateMany({
      where: { bookId, isFreePreview: true, ...(first ? { NOT: { id: first.id } } : {}) },
      data: { isFreePreview: false },
    });
    return;
  }

  if (!wasFree && nowFree) {
    // PAID/SUBSCRIBERS → FREE: nothing is locked anymore, so clear the flags.
    await prisma.chapter.updateMany({
      where: { bookId, isFreePreview: true },
      data: { isFreePreview: false },
    });
  }
}

async function uniqueSlug(
  base: string,
  taken: (slug: string) => Promise<boolean>,
): Promise<string> {
  const root = generateSlug(base) || generateSlug("untitled", true);
  if (!(await taken(root))) return root;
  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = generateSlug(base, true);
    if (!(await taken(candidate))) return candidate;
  }
  return generateSlug(`${base}-${Date.now()}`, true);
}

function articleOrderBy(sort: ListContentQuery["sort"]): Prisma.ArticleOrderByWithRelationInput {
  switch (sort) {
    case "popular":
      return { viewCount: "desc" };
    case "title":
      return { title: "asc" };
    case "oldest":
      return { createdAt: "asc" };
    default:
      return { publishedAt: "desc" };
  }
}

function bookOrderBy(sort: ListContentQuery["sort"]): Prisma.BookOrderByWithRelationInput {
  switch (sort) {
    case "popular":
      return { viewCount: "desc" };
    case "title":
      return { title: "asc" };
    case "oldest":
      return { createdAt: "asc" };
    default:
      return { publishedAt: "desc" };
  }
}

// ----------------------------- Articles -----------------------------

export async function listArticles(
  query: ListContentQuery,
  viewer: ViewerContext,
): Promise<Paginated<ArticleCard>> {
  const { page, pageSize, skip, take } = getPagination(query);
  const mine = query.mine === true && viewer.userId !== null;

  const where: Prisma.ArticleWhereInput = {
    ...(mine ? { authorId: viewer.userId! } : { status: "PUBLISHED" }),
    ...(mine && query.status ? { status: query.status } : {}),
    ...(query.authorId && !mine ? { authorId: query.authorId, status: "PUBLISHED" } : {}),
    ...(query.access ? { access: query.access } : {}),
    ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    ...(query.categorySlug ? { category: { slug: query.categorySlug } } : {}),
    ...(query.tag ? { tags: { some: { tag: { slug: generateSlug(query.tag) } } } } : {}),
    ...(query.q
      ? {
          OR: [
            { title: { contains: query.q, mode: "insensitive" } },
            { excerpt: { contains: query.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    contentRepository.findArticles(where, skip, take, articleOrderBy(query.sort)),
    contentRepository.countArticles(where),
  ]);

  return paginatedResult(rows.map(mapArticleCard), total, page, pageSize);
}

export async function createArticle(
  input: CreateArticleInput,
  viewer: ViewerContext,
): Promise<ArticleCard> {
  if (!viewer.userId) throw forbidden();
  assertPricing(input.access, input.priceCents);
  await assertCategory(input.categoryId);

  const currencyCode = await resolveCurrency(input.currencyCode);
  const contentText = input.contentText ?? "";
  const wordCount = countWords(contentText);
  const slug = await uniqueSlug(input.slug ?? input.title, (value) =>
    contentRepository.articleSlugTaken(value),
  );

  const record = await contentRepository.createArticle({
    authorId: viewer.userId,
    slug,
    title: input.title,
    excerpt: input.excerpt?.trim() || null,
    content: (input.content ?? {}) as Prisma.InputJsonValue,
    contentText,
    coverImageUrl: input.coverImageUrl ?? null,
    categoryId: input.categoryId ?? null,
    access: input.access,
    priceCents: input.access === "PAID" ? input.priceCents : 0,
    currencyCode,
    wordCount,
    readingMinutes: readingTimeMinutes(wordCount),
    seoTitle: input.seoTitle?.trim() || null,
    seoDescription: input.seoDescription?.trim() || null,
    status: "DRAFT",
  });

  if (input.tags?.length) {
    const tagIds = await contentRepository.resolveTagIds(input.tags, generateSlug);
    await contentRepository.setArticleTags(record.id, tagIds);
  }

  const fresh = await contentRepository.findArticleById(record.id);
  return mapArticleCard(fresh!);
}

export async function updateArticle(
  id: string,
  input: UpdateArticleInput,
  viewer: ViewerContext,
): Promise<ArticleCard> {
  const existing = await contentRepository.findArticleById(id);
  if (!existing) throw notFound("Article not found");
  assertManageable(viewer, existing.authorId);

  const access = input.access ?? existing.access;
  const priceCents = input.priceCents ?? existing.priceCents;
  assertPricing(access, priceCents);
  if (input.categoryId !== undefined) await assertCategory(input.categoryId);

  const currencyCode =
    input.currencyCode !== undefined
      ? await resolveCurrency(input.currencyCode)
      : existing.currencyCode;

  // CHANGE (access-control): articles have no chapters, so there is nothing to
  // sync. The access decision is recomputed per request from `access`, which
  // means a tier flip takes effect immediately without any stored-flag repair.
  // This comment guards against a future chapter-like model being added here.
  const contentText = input.contentText ?? existing.contentText;
  const wordCount = input.contentText !== undefined ? countWords(contentText) : existing.wordCount;

  const slug =
    input.slug && input.slug !== existing.slug
      ? await uniqueSlug(input.slug, (value) => contentRepository.articleSlugTaken(value, id))
      : existing.slug;

  await contentRepository.updateArticle(id, {
    ...(input.title !== undefined ? { title: input.title } : {}),
    slug,
    ...(input.excerpt !== undefined ? { excerpt: input.excerpt?.trim() || null } : {}),
    ...(input.content !== undefined ? { content: input.content as Prisma.InputJsonValue } : {}),
    ...(input.contentText !== undefined ? { contentText } : {}),
    ...(input.coverImageUrl !== undefined ? { coverImageUrl: input.coverImageUrl } : {}),
    ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
    access,
    priceCents: access === "PAID" ? priceCents : 0,
    currencyCode,
    wordCount,
    readingMinutes: readingTimeMinutes(wordCount),
    ...(input.seoTitle !== undefined ? { seoTitle: input.seoTitle?.trim() || null } : {}),
    ...(input.seoDescription !== undefined
      ? { seoDescription: input.seoDescription?.trim() || null }
      : {}),
  });

  if (input.tags !== undefined) {
    const tagIds = await contentRepository.resolveTagIds(input.tags, generateSlug);
    await contentRepository.setArticleTags(id, tagIds);
  }

  const fresh = await contentRepository.findArticleById(id);
  return mapArticleCard(fresh!);
}

export async function archiveArticle(id: string, viewer: ViewerContext): Promise<void> {
  const existing = await contentRepository.findArticleById(id);
  if (!existing) throw notFound("Article not found");
  assertManageable(viewer, existing.authorId);
  await contentRepository.updateArticle(id, { status: "ARCHIVED" });
}

// ----------------------------- Books -----------------------------

export async function listBooks(
  query: ListContentQuery,
  viewer: ViewerContext,
): Promise<Paginated<BookCard>> {
  const { page, pageSize, skip, take } = getPagination(query);
  const mine = query.mine === true && viewer.userId !== null;

  const where: Prisma.BookWhereInput = {
    ...(mine ? { authorId: viewer.userId! } : { status: "PUBLISHED" }),
    ...(mine && query.status ? { status: query.status } : {}),
    ...(query.authorId && !mine ? { authorId: query.authorId, status: "PUBLISHED" } : {}),
    ...(query.access ? { access: query.access } : {}),
    ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    ...(query.categorySlug ? { category: { slug: query.categorySlug } } : {}),
    ...(query.tag ? { tags: { some: { tag: { slug: generateSlug(query.tag) } } } } : {}),
    ...(query.q
      ? {
          OR: [
            { title: { contains: query.q, mode: "insensitive" } },
            { subtitle: { contains: query.q, mode: "insensitive" } },
            { description: { contains: query.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    contentRepository.findBooks(where, skip, take, bookOrderBy(query.sort)),
    contentRepository.countBooks(where),
  ]);

  return paginatedResult(rows.map(mapBookCard), total, page, pageSize);
}

export async function createBook(input: CreateBookInput, viewer: ViewerContext): Promise<BookCard> {
  if (!viewer.userId) throw forbidden();
  assertPricing(input.access, input.priceCents);
  await assertCategory(input.categoryId);

  const currencyCode = await resolveCurrency(input.currencyCode);
  const slug = await uniqueSlug(input.slug ?? input.title, (value) =>
    contentRepository.bookSlugTaken(value),
  );

  const record = await contentRepository.createBook({
    authorId: viewer.userId,
    slug,
    title: input.title,
    subtitle: input.subtitle?.trim() || null,
    description: input.description?.trim() || null,
    coverImageUrl: input.coverImageUrl ?? null,
    categoryId: input.categoryId ?? null,
    language: input.language,
    isbn: input.isbn?.trim() || null,
    access: input.access,
    priceCents: input.access === "PAID" ? input.priceCents : 0,
    currencyCode,
    status: "DRAFT",
  });

  if (input.tags?.length) {
    const tagIds = await contentRepository.resolveTagIds(input.tags, generateSlug);
    await contentRepository.setBookTags(record.id, tagIds);
  }

  const fresh = await contentRepository.findBookById(record.id);
  return mapBookCard(fresh!);
}

export async function updateBook(
  id: string,
  input: UpdateBookInput,
  viewer: ViewerContext,
): Promise<BookCard> {
  const existing = await contentRepository.findBookById(id);
  if (!existing) throw notFound("Book not found");
  assertManageable(viewer, existing.authorId);

  const access = input.access ?? existing.access;
  const priceCents = input.priceCents ?? existing.priceCents;
  assertPricing(access, priceCents);
  if (input.categoryId !== undefined) await assertCategory(input.categoryId);

  const currencyCode =
    input.currencyCode !== undefined
      ? await resolveCurrency(input.currencyCode)
      : existing.currencyCode;

  const slug =
    input.slug && input.slug !== existing.slug
      ? await uniqueSlug(input.slug, (value) => contentRepository.bookSlugTaken(value, id))
      : existing.slug;

  await contentRepository.updateBook(id, {
    ...(input.title !== undefined ? { title: input.title } : {}),
    slug,
    ...(input.subtitle !== undefined ? { subtitle: input.subtitle?.trim() || null } : {}),
    ...(input.description !== undefined ? { description: input.description?.trim() || null } : {}),
    ...(input.coverImageUrl !== undefined ? { coverImageUrl: input.coverImageUrl } : {}),
    ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
    ...(input.language !== undefined ? { language: input.language } : {}),
    ...(input.isbn !== undefined ? { isbn: input.isbn?.trim() || null } : {}),
    access,
    priceCents: access === "PAID" ? priceCents : 0,
    currencyCode,
  });

  // CHANGE (access-control): a tier change must not leave stale preview flags
  // behind, or the whole book renders unlocked with no BuyButton.
  await syncPreviewChapters(id, existing.access, access);

  if (input.tags !== undefined) {
    const tagIds = await contentRepository.resolveTagIds(input.tags, generateSlug);
    await contentRepository.setBookTags(id, tagIds);
  }

  const fresh = await contentRepository.findBookById(id);
  return mapBookCard(fresh!);
}

export async function archiveBook(id: string, viewer: ViewerContext): Promise<void> {
  const existing = await contentRepository.findBookById(id);
  if (!existing) throw notFound("Book not found");
  assertManageable(viewer, existing.authorId);
  await contentRepository.updateBook(id, { status: "ARCHIVED" });
}

// ----------------------------- Categories -----------------------------

export async function listCategories(includeInactive: boolean) {
  const rows = await contentRepository.listCategories(includeInactive);
  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    coverImageUrl: row.coverImageUrl,
    parentId: row.parentId,
    parent: row.parent,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    stats: { articles: row._count.articles, books: row._count.books },
  }));
}

export async function getCategoryBySlug(slug: string) {
  const category = await contentRepository.findCategoryBySlug(slug);
  if (!category || !category.isActive) throw notFound("Category not found");

  return {
    id: category.id,
    slug: category.slug,
    name: category.name,
    description: category.description,
    coverImageUrl: category.coverImageUrl,
    parentId: category.parentId,
    parent: category.parent,
    children: category.children,
    stats: { articles: category._count.articles, books: category._count.books },
  };
}

export async function createCategory(input: CreateCategoryInput) {
  const slug = await uniqueSlug(input.slug ?? input.name, (value) =>
    contentRepository.categorySlugTaken(value),
  );
  if (input.parentId) {
    const parent = await contentRepository.findCategoryById(input.parentId);
    if (!parent) throw badRequest("Invalid parent category", { field: "parentId" });
  }

  return contentRepository.createCategory({
    slug,
    name: input.name,
    description: input.description?.trim() || null,
    coverImageUrl: input.coverImageUrl ?? null,
    parentId: input.parentId ?? null,
    sortOrder: input.sortOrder,
    isActive: input.isActive,
  });
}

export async function updateCategory(id: string, input: UpdateCategoryInput) {
  const existing = await contentRepository.findCategoryById(id);
  if (!existing) throw notFound("Category not found");

  const slug =
    input.slug && input.slug !== id
      ? await uniqueSlug(input.slug, (value) => contentRepository.categorySlugTaken(value, id))
      : undefined;

  return contentRepository.updateCategory(id, {
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(slug ? { slug } : {}),
    ...(input.description !== undefined ? { description: input.description?.trim() || null } : {}),
    ...(input.coverImageUrl !== undefined ? { coverImageUrl: input.coverImageUrl } : {}),
    ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
    ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
    ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
  });
}

export function previewText(text: string, maxLength = 240): string {
  return truncate(text.replace(/\s+/g, " ").trim(), maxLength);
}
