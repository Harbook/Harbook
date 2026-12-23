import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { contentRepository } from "@/server/content/content.repository";
import {
  canManage,
  countWords,
  mapArticleCard,
  mapBookCard,
  type ViewerContext,
} from "@/server/content/content.service";
import { mapChapterMeta } from "@/server/content/content-access.service";
import type { PublishDraftInput } from "@/server/content/content.schema";
import { badRequest, forbidden, notFound } from "@/server/core/errors";
import { ensureProduct } from "@/server/marketplace/product.service";
import { createLogger } from "@/server/core/logger";
import { readingTimeMinutes } from "@/lib/format";
import { generateSlug } from "@/lib/utils";
import { assertCollaborationPublicationAllowed } from "@/server/collaboration/readiness.service";

const logger = createLogger("publication-service");

/**
 * Overrides accepted by `publishDraft`. Every field except `draftId` is
 * optional; omitted fields fall back to the draft's own values (or a safe
 * default like FREE / 0).
 *
 * NOTE: `PublishDraftInput` is re-exported from `content.schema.ts`. Ideally
 * that schema should also mark these fields optional — this type is kept here
 * so the service compiles even if the upstream schema is strict.
 */
export type PublishDraftOverrides = Omit<
  PublishDraftInput,
  "access" | "priceCents" | "coverImageUrl" | "excerpt" | "categoryId" | "currencyCode" | "tags"
> & {
  access?: "FREE" | "PAID" | "SUBSCRIBERS";
  priceCents?: number;
  coverImageUrl?: string | null;
  excerpt?: string | null;
  categoryId?: string | null;
  currencyCode?: string;
  tags?: string[];
};

function assertPublishable(title: string, contentText: string): void {
  if (!title.trim()) throw badRequest("A title is required before publishing", { field: "title" });
  if (countWords(contentText) < 1) {
    throw badRequest("Content cannot be empty when publishing", { field: "content" });
  }
}

function assertPaidPricing(access: string, priceCents: number): void {
  if (access === "PAID" && priceCents <= 0) {
    throw badRequest("Paid content requires a price above zero", { field: "priceCents" });
  }
}

async function resolveCurrencyCode(code?: string): Promise<string> {
  const currency = code
    ? await contentRepository.findActiveCurrency(code)
    : await contentRepository.findDefaultCurrency();
  if (!currency) throw badRequest("Currency is not enabled", { field: "currencyCode" });
  return currency.code;
}

/**
 * CHANGE (access-control): auto-list paid content at publish time.
 *
 * Before this, a paid book/article had no Product row until the very first
 * BuyButton click, where /marketplace/items lazily created one with no
 * transaction. Two consequences:
 *   1. the marketplace browse page showed nothing for freshly published paid
 *      works (it only lists Product rows),
 *   2. concurrent first clicks raced on prisma.product.create.
 *
 * Listing at publish makes the work discoverable immediately and moves the
 * creation into a single, awaited call. A failure here must never block
 * publishing — the lazy path in /marketplace/items stays as a fallback.
 */
async function autoListIfPaid(
  targetType: "ARTICLE" | "BOOK",
  targetId: string,
  priceCents: number,
  currencyCode: string,
  viewer: ViewerContext,
): Promise<void> {
  if (priceCents <= 0) return;
  try {
    await ensureProduct(
      { targetType, targetId, priceCents, currencyCode },
      { userId: viewer.userId!, permissions: viewer.permissions },
    );
  } catch (error) {
    logger.warn(
      { err: error, targetType, targetId },
      "Auto-list at publish failed; /marketplace/items will retry lazily",
    );
  }
}

export async function publishArticle(id: string, viewer: ViewerContext) {
  const article = await contentRepository.findArticleById(id);
  if (!article) throw notFound("Article not found");
  if (!canManage(viewer, article.authorId)) throw forbidden();
  await assertCollaborationPublicationAllowed("ARTICLE", id);

  assertPublishable(article.title, article.contentText);
  assertPaidPricing(article.access, article.priceCents);

  const updated = await contentRepository.updateArticle(id, {
    status: "PUBLISHED",
    publishedAt: article.publishedAt ?? new Date(),
    readingMinutes: readingTimeMinutes(article.wordCount),
  });

  // CHANGE (access-control): paid articles become buyable the moment they go live.
  if (updated.access === "PAID") {
    await autoListIfPaid("ARTICLE", id, updated.priceCents, updated.currencyCode, viewer);
  }

  logger.info({ articleId: id, access: updated.access }, "Article published");
  return mapArticleCard(updated);
}

export async function unpublishArticle(id: string, viewer: ViewerContext) {
  const article = await contentRepository.findArticleById(id);
  if (!article) throw notFound("Article not found");
  if (!canManage(viewer, article.authorId)) throw forbidden();

  const updated = await contentRepository.updateArticle(id, { status: "UNPUBLISHED" });
  logger.info({ articleId: id }, "Article unpublished");
  return mapArticleCard(updated);
}

export async function publishBook(id: string, viewer: ViewerContext) {
  const book = await contentRepository.findBookById(id);
  if (!book) throw notFound("Book not found");
  if (!canManage(viewer, book.authorId)) throw forbidden();
  await assertCollaborationPublicationAllowed("BOOK", id);

  assertPaidPricing(book.access, book.priceCents);
  const publishedChapters = book.chapters.filter((chapter) => chapter.status === "PUBLISHED");
  if (publishedChapters.length === 0) {
    throw badRequest("Publish at least one chapter before publishing the book");
  }

  const wordCount = await contentRepository.syncBookWordCount(id);
  const updated = await contentRepository.updateBook(id, {
    status: "PUBLISHED",
    publishedAt: book.publishedAt ?? new Date(),
    wordCount,
  });

  // CHANGE (access-control): paid books become buyable the moment they go live.
  if (updated.access === "PAID") {
    await autoListIfPaid("BOOK", id, updated.priceCents, updated.currencyCode, viewer);
  }

  logger.info({ bookId: id, access: updated.access }, "Book published");
  return mapBookCard(updated);
}

export async function unpublishBook(id: string, viewer: ViewerContext) {
  const book = await contentRepository.findBookById(id);
  if (!book) throw notFound("Book not found");
  if (!canManage(viewer, book.authorId)) throw forbidden();

  const updated = await contentRepository.updateBook(id, { status: "UNPUBLISHED" });
  logger.info({ bookId: id }, "Book unpublished");
  return mapBookCard(updated);
}

export async function publishChapter(id: string, viewer: ViewerContext) {
  const chapter = await contentRepository.findChapterById(id);
  if (!chapter) throw notFound("Chapter not found");
  if (!canManage(viewer, chapter.book.authorId)) throw forbidden();
  await assertCollaborationPublicationAllowed("BOOK", chapter.bookId);

  assertPublishable(chapter.title, chapter.contentText);

  const updated = await contentRepository.updateChapter(id, {
    status: "PUBLISHED",
    publishedAt: chapter.publishedAt ?? new Date(),
  });
  await contentRepository.syncBookWordCount(chapter.bookId);

  logger.info({ chapterId: id }, "Chapter published");
  return mapChapterMeta(updated);
}

export async function unpublishChapter(id: string, viewer: ViewerContext) {
  const chapter = await contentRepository.findChapterById(id);
  if (!chapter) throw notFound("Chapter not found");
  if (!canManage(viewer, chapter.book.authorId)) throw forbidden();

  const updated = await contentRepository.updateChapter(id, { status: "UNPUBLISHED" });
  await contentRepository.syncBookWordCount(chapter.bookId);
  return mapChapterMeta(updated);
}

/**
 * Publishes an editor draft into its linked Article/Book (created on first
 * publish, updated on subsequent ones). The draft keeps its own history.
 *
 * Every override is optional — omitted values fall back to the draft's own
 * data (or FREE / 0 for access/price).
 */
export async function publishDraft(input: PublishDraftOverrides, viewer: ViewerContext) {
  if (!viewer.userId) throw forbidden();

  const draft = await prisma.draft.findUnique({
    where: { id: input.draftId },
    include: {
      article: { select: { id: true } },
      book: { select: { id: true } },
      tags: { select: { tag: { select: { name: true } } } },
    },
  });

  if (!draft || draft.deletedAt) throw notFound("Draft not found");
  if (draft.authorId !== viewer.userId) throw forbidden();
  if (draft.type === "POST") throw badRequest("Feed posts are published from the feed composer");

  // Resolve defaults once so every downstream branch uses the same values.
  const access = input.access ?? "FREE";
  const priceCents = input.priceCents ?? 0;

  assertPublishable(draft.title, draft.contentText);
  assertPaidPricing(access, priceCents);

  const currencyCode = await resolveCurrencyCode(input.currencyCode);
  const tagNames = input.tags ?? draft.tags.map(({ tag }) => tag.name);
  const tagIds = tagNames.length
    ? await contentRepository.resolveTagIds(tagNames, generateSlug)
    : [];
  const wordCount = draft.wordCount || countWords(draft.contentText);
  const now = new Date();

  if (draft.type === "ARTICLE") {
    const existingId = draft.article?.id;
    if (existingId) await assertCollaborationPublicationAllowed("ARTICLE", existingId);
    const slug = existingId
      ? (await contentRepository.findArticleById(existingId))!.slug
      : await (async () => {
          const root = generateSlug(draft.title) || generateSlug("article", true);
          return (await contentRepository.articleSlugTaken(root))
            ? generateSlug(draft.title, true)
            : root;
        })();

    const data = {
      slug,
      title: draft.title,
      excerpt: input.excerpt?.trim() || draft.excerpt || null,
      content: draft.content as Prisma.InputJsonValue,
      contentText: draft.contentText,
      coverImageUrl: input.coverImageUrl ?? draft.coverImageUrl,
      categoryId: input.categoryId ?? draft.categoryId,
      access: access,
      priceCents: access === "PAID" ? priceCents : 0,
      currencyCode,
      wordCount,
      readingMinutes: readingTimeMinutes(wordCount),
      status: "PUBLISHED" as const,
      publishedAt: now,
    };

    const article = existingId
      ? await contentRepository.updateArticle(existingId, data)
      : await contentRepository.createArticle({
          ...data,
          authorId: viewer.userId,
          draftId: draft.id,
        });

    await contentRepository.setArticleTags(article.id, tagIds);
    await prisma.draft.update({ where: { id: draft.id }, data: { publishedAt: now } });

    // CHANGE (access-control): auto-list when the draft shipped as paid.
    if (access === "PAID" && priceCents > 0) {
      await autoListIfPaid("ARTICLE", article.id, priceCents, currencyCode, viewer);
    }

    logger.info({ draftId: draft.id, articleId: article.id, access }, "Draft published as article");
    return {
      targetType: "ARTICLE" as const,
      content: mapArticleCard((await contentRepository.findArticleById(article.id))!),
    };
  }

  const existingId = draft.book?.id;
  if (existingId) await assertCollaborationPublicationAllowed("BOOK", existingId);
  const slug = existingId
    ? (await contentRepository.findBookById(existingId))!.slug
    : await (async () => {
        const root = generateSlug(draft.title) || generateSlug("book", true);
        return (await contentRepository.bookSlugTaken(root))
          ? generateSlug(draft.title, true)
          : root;
      })();

  const data = {
    slug,
    title: draft.title,
    description: input.excerpt?.trim() || draft.excerpt || null,
    coverImageUrl: input.coverImageUrl ?? draft.coverImageUrl,
    categoryId: input.categoryId ?? draft.categoryId,
    access: access,
    priceCents: access === "PAID" ? priceCents : 0,
    currencyCode,
    wordCount,
  };

  const book = existingId
    ? await contentRepository.updateBook(existingId, data)
    : await contentRepository.createBook({
        ...data,
        authorId: viewer.userId,
        draftId: draft.id,
        status: "DRAFT",
      });

  await contentRepository.setBookTags(book.id, tagIds);

  // A book draft becomes its first chapter so the book is immediately readable.
  const chapterCount = await contentRepository.countChapters(book.id, {});
  if (chapterCount === 0) {
    const chapterSlug = generateSlug(draft.title) || generateSlug("chapter", true);
    await contentRepository.createChapter({
      bookId: book.id,
      title: draft.title,
      slug: (await contentRepository.chapterSlugTaken(book.id, chapterSlug))
        ? generateSlug(draft.title, true)
        : chapterSlug,
      orderIndex: 0,
      content: draft.content as Prisma.InputJsonValue,
      contentText: draft.contentText,
      wordCount,
      status: "PUBLISHED",
      publishedAt: now,
      // CHANGE (access-control): the first chapter is always the preview, even
      // for paid works — that is the whole point of a preview. Marking it only
      // when the work is free left paid books with no preview chapter at all,
      // and (combined with a later tier flip) with a stale one.
      isFreePreview: true,
    });
  } else if (existingId) {
    // CHANGE (published-editing): republish must write the draft content back
    // into the first chapter, otherwise the LIVE book keeps stale content and
    // edits made in the editor never reach readers.
    const firstChapter = await prisma.chapter.findFirst({
      where: { bookId: book.id },
      orderBy: { orderIndex: "asc" },
      select: { id: true },
    });
    if (firstChapter) {
      await contentRepository.updateChapter(firstChapter.id, {
        title: draft.title,
        content: draft.content as Prisma.InputJsonValue,
        contentText: draft.contentText,
        wordCount,
      });
    }
  }

  await contentRepository.syncBookWordCount(book.id);
  const published = await contentRepository.updateBook(book.id, {
    status: "PUBLISHED",
    publishedAt: book.publishedAt ?? now,
  });
  await prisma.draft.update({ where: { id: draft.id }, data: { publishedAt: now } });

  // CHANGE (access-control): auto-list when the draft shipped as paid.
  if (access === "PAID" && priceCents > 0) {
    await autoListIfPaid("BOOK", book.id, priceCents, currencyCode, viewer);
  }

  logger.info({ draftId: draft.id, bookId: book.id, access }, "Draft published as book");
  return {
    targetType: "BOOK" as const,
    content: mapBookCard((await contentRepository.findBookById(published.id))!),
  };
}
