import type { Prisma } from "@prisma/client";
import {
  contentRepository,
  type ArticleRecord,
  type BookRecord,
  type ChapterRecord,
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

export interface ArticleDetail {
  article: ReturnType<typeof mapArticleCard>;
  content: Prisma.JsonValue | null;
  contentText: string;
  locked: boolean;
  accessReason: AccessReason;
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
    };
  }

  return {
    article: card,
    content: null,
    contentText: record.excerpt ?? previewText(record.contentText),
    locked: true,
    accessReason: decision.reason,
  };
}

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

  const chapters = record.chapters
    .filter((chapter) => isOwnerOrAdmin || chapter.status === "PUBLISHED")
    .map((chapter) => ({
      id: chapter.id,
      slug: chapter.slug,
      title: chapter.title,
      orderIndex: chapter.orderIndex,
      status: chapter.status,
      isFreePreview: chapter.isFreePreview,
      wordCount: chapter.wordCount,
      publishedAt: chapter.publishedAt?.toISOString() ?? null,
      locked: !(decision.allowed || chapter.isFreePreview),
    }));

  return {
    book: mapBookCard(record),
    chapters,
    locked: !decision.allowed,
    accessReason: decision.reason,
  };
}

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

function mapChapterMeta(record: ChapterRecord) {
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
  const allowed = isOwnerOrAdmin || (published && (bookDecision.allowed || record.isFreePreview));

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
