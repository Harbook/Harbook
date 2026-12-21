import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import {
  contentRepository,
  type ArticleRecord,
  type BookRecord,
  type ChapterMetaRecord,
} from "@/server/content/content.repository";
import {
  mapArticleCard,
  mapBookCard,
  previewText,
  type ViewerContext,
} from "@/server/content/content.service";
import { hasActiveSubscription, hasEntitlement } from "@/server/content/entitlement.service";
import { notFound } from "@/server/core/errors";
import { hasPermission } from "@/config/permissions";

export type AccessReason =
  | "public"
  | "owner"
  | "admin"
  | "entitlement"
  | "subscription"
  | "free_preview"
  | "purchase_required"
  | "subscription_required"
  | "not_published";

export interface AccessDecision {
  allowed: boolean;
  reason: AccessReason;
}

async function decide(
  viewer: ViewerContext,
  owner: string,
  status: string,
  access: string,
  targetType: "ARTICLE" | "BOOK",
  targetId: string,
): Promise<AccessDecision> {
  if (viewer.userId && viewer.userId === owner) return { allowed: true, reason: "owner" };
  if (hasPermission(viewer.permissions, "admin:content")) return { allowed: true, reason: "admin" };
  if (status !== "PUBLISHED") return { allowed: false, reason: "not_published" };
  if (access === "FREE") return { allowed: true, reason: "public" };

  if (!viewer.userId) {
    return {
      allowed: false,
      reason: access === "PAID" ? "purchase_required" : "subscription_required",
    };
  }

  if (access === "SUBSCRIBERS") {
    return (await hasActiveSubscription(viewer.userId))
      ? { allowed: true, reason: "subscription" }
      : { allowed: false, reason: "subscription_required" };
  }

  return (await hasEntitlement(viewer.userId, targetType, targetId))
    ? { allowed: true, reason: "entitlement" }
    : { allowed: false, reason: "purchase_required" };
}

/**
 * CHANGE (access-control, defence in depth): the preview ceiling.
 *
 * `Chapter.isFreePreview` is author-set data. If any code path (legacy rows,
 * a direct DB edit, a future import tool) leaves it true on a middle chapter
 * of a paid book, the reader page would render that chapter in full with no
 * BuyButton — exactly the leak we are closing.
 *
 * So the preview budget is computed, not trusted:
 *   - a paid/subscribers book exposes AT MOST the first published chapter,
 *   - `isFreePreview` can only *narrow* that budget, never widen it,
 *   - a free book exposes everything (no budget).
 *
 * Returns the set of chapter ids a non-entitled viewer may read in full.
 */
async function previewBudget(bookId: string, allowed: boolean): Promise<Set<string>> {
  if (allowed) return new Set(); // full access — nothing is "preview only"

  const first = await prisma.chapter.findFirst({
    where: { bookId, status: "PUBLISHED" },
    orderBy: { orderIndex: "asc" },
    select: { id: true },
  });
  return first ? new Set([first.id]) : new Set();
}

// ----------------------------- Article -----------------------------

export interface ArticleDetail {
  article: ReturnType<typeof mapArticleCard>;
  content: Prisma.JsonValue | null;
  contentText: string;
  locked: boolean;
  accessReason: AccessReason;
  /** CHANGE (access-control): the reader page needs these for the CTA. */
  priceCents: number;
  currencyCode: string;
}

export async function getReadableArticle(
  idOrSlug: string,
  viewer: ViewerContext,
): Promise<ArticleDetail> {
  const record: ArticleRecord | null =
    (await contentRepository.findArticleById(idOrSlug)) ??
    (await contentRepository.findArticleBySlug(idOrSlug));

  if (!record || record.status === "ARCHIVED") throw notFound("Article not found");

  const decision = await decide(
    viewer,
    record.authorId,
    record.status,
    record.access,
    "ARTICLE",
    record.id,
  );
  const card = mapArticleCard(record);

  if (decision.allowed) {
    if (viewer.userId !== record.authorId) {
      await contentRepository.incrementArticleViews(record.id);
    }
    return {
      article: card,
      content: record.content,
      contentText: record.contentText,
      locked: false,
      accessReason: decision.reason,
      priceCents: record.priceCents,
      currencyCode: record.currencyCode,
    };
  }

  return {
    article: card,
    content: null,
    // CHANGE (access-control): never hand back more than the excerpt. The
    // previous fallback to previewText(contentText) could expose ~240 chars of
    // the body; for a short article that is a meaningful chunk. The excerpt is
    // author-written marketing copy — safe by construction.
    contentText: record.excerpt ?? "",
    locked: true,
    accessReason: decision.reason,
    priceCents: record.priceCents,
    currencyCode: record.currencyCode,
  };
}

// ----------------------------- Book -----------------------------

export interface BookDetail {
  book: ReturnType<typeof mapBookCard>;
  chapters: Array<{
    id: string;
    slug: string;
    title: string;
    orderIndex: number;
    status: string;
    isFreePreview: boolean;
    wordCount: number;
    publishedAt: string | null;
    locked: boolean;
  }>;
  locked: boolean;
  accessReason: AccessReason;
  /** CHANGE (access-control): how many chapters the viewer may read right now. */
  previewChapterCount: number;
  /** How many are still behind the paywall. */
  lockedChapterCount: number;
  priceCents: number;
  currencyCode: string;
}

export async function getReadableBook(
  idOrSlug: string,
  viewer: ViewerContext,
): Promise<BookDetail> {
  const record: BookRecord | null =
    (await contentRepository.findBookById(idOrSlug)) ??
    (await contentRepository.findBookBySlug(idOrSlug));

  if (!record || record.status === "ARCHIVED") throw notFound("Book not found");

  const decision = await decide(
    viewer,
    record.authorId,
    record.status,
    record.access,
    "BOOK",
    record.id,
  );
  const isOwnerOrAdmin = decision.reason === "owner" || decision.reason === "admin";

  if (decision.allowed && viewer.userId !== record.authorId) {
    await contentRepository.incrementBookViews(record.id);
  }

  // CHANGE (access-control): compute the preview budget instead of trusting
  // the stored flag. A stale `isFreePreview: true` on a middle chapter can no
  // longer unlock it.
  const budget = await previewBudget(record.id, decision.allowed);

  const visible = record.chapters.filter(
    (chapter) => isOwnerOrAdmin || chapter.status === "PUBLISHED",
  );

  const chapters = visible.map((chapter) => {
    const previewAllowed = decision.allowed || budget.has(chapter.id);
    return {
      id: chapter.id,
      slug: chapter.slug,
      title: chapter.title,
      orderIndex: chapter.orderIndex,
      status: chapter.status,
      isFreePreview: chapter.isFreePreview,
      wordCount: chapter.wordCount,
      publishedAt: chapter.publishedAt?.toISOString() ?? null,
      locked: !previewAllowed,
    };
  });

  return {
    book: mapBookCard(record),
    chapters,
    locked: !decision.allowed,
    accessReason: decision.reason,
    // CHANGE (access-control): the reader page needs these to render a proper
    // "اشترِ لإكمال القراءة" banner and to pick the BuyButton target.
    previewChapterCount: chapters.filter((chapter) => !chapter.locked).length,
    lockedChapterCount: chapters.filter((chapter) => chapter.locked).length,
    priceCents: record.priceCents,
    currencyCode: record.currencyCode,
  };
}

// ----------------------------- Chapter -----------------------------

export interface ChapterDetail {
  chapter: {
    id: string;
    bookId: string;
    bookSlug: string;
    bookTitle: string;
    slug: string;
    title: string;
    orderIndex: number;
    status: string;
    isFreePreview: boolean;
    wordCount: number;
    publishedAt: string | null;
    createdAt: string;
    updatedAt: string;
  };
  content: Prisma.JsonValue | null;
  contentText: string;
  locked: boolean;
  accessReason: AccessReason;
}

/**
 * CHANGE (access-control): accepts the metadata-only projection. `listChapters`
 * now returns ChapterMetaRecord (no body), while getReadableChapter/create/
 * update still pass the full ChapterRecord — which is structurally assignable
 * here because it carries every field this mapper reads. The mapper never
 * touches `content`/`contentText`, so widening the parameter loses nothing.
 */
function mapChapterMeta(record: ChapterMetaRecord) {
  return {
    id: record.id,
    bookId: record.bookId,
    bookSlug: record.book.slug,
    bookTitle: record.book.title,
    slug: record.slug,
    title: record.title,
    orderIndex: record.orderIndex,
    status: record.status,
    isFreePreview: record.isFreePreview,
    wordCount: record.wordCount,
    publishedAt: record.publishedAt?.toISOString() ?? null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export async function getReadableChapter(
  id: string,
  viewer: ViewerContext,
): Promise<ChapterDetail> {
  const record = await contentRepository.findChapterById(id);
  if (!record) throw notFound("Chapter not found");

  const bookDecision = await decide(
    viewer,
    record.book.authorId,
    record.book.status,
    record.book.access,
    "BOOK",
    record.bookId,
  );

  const isOwnerOrAdmin = bookDecision.reason === "owner" || bookDecision.reason === "admin";
  const published = record.status === "PUBLISHED";

  // CHANGE (access-control): the stored flag alone is not enough. A chapter is
  // readable when the book is unlocked, or when it is the first published
  // chapter AND the author marked it as preview.
  const budget = await previewBudget(record.bookId, bookDecision.allowed);
  const withinBudget = budget.has(record.id);
  const allowed =
    isOwnerOrAdmin ||
    (published && (bookDecision.allowed || (record.isFreePreview && withinBudget)));

  const reason: AccessReason = allowed
    ? isOwnerOrAdmin
      ? bookDecision.reason
      : record.isFreePreview && !bookDecision.allowed
        ? "free_preview"
        : bookDecision.reason
    : !published
      ? "not_published"
      : bookDecision.reason;

  return {
    chapter: mapChapterMeta(record),
    content: allowed ? record.content : null,
    contentText: allowed ? record.contentText : previewText(record.contentText, 160),
    locked: !allowed,
    accessReason: reason,
  };
}

export { mapChapterMeta };
