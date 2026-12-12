import { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { contentRepository } from "@/server/content/content.repository";
import { publishDraft as publishDraftToContent } from "@/server/content/publication.service";
import type { PublishDraftInput } from "@/server/content/content.schema";
import { conflict, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import {
  editorRepository,
  type DraftRecord,
  draftInclude,
} from "@/server/editor/editor.repository";
import { createEmptyDocument, processDocument } from "@/server/editor/document.service";
import { createSnapshot, restoreVersion } from "@/server/editor/revision.service";
import type {
  CreateDraftInput,
  ListDraftsQuery,
  UpdateDraftInput,
} from "@/server/editor/editor.schema";
import { generateSlug } from "@/lib/utils";
import type { Paginated } from "@/types/api.types";

export interface DraftSummary {
  id: string;
  type: string;
  title: string;
  excerpt: string | null;
  coverImageUrl: string | null;
  categoryId: string | null;
  category: { id: string; slug: string; name: string } | null;
  wordCount: number;
  settings: Record<string, unknown>;
  lastSavedAt: string;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  tags: Array<{ id: string; slug: string; name: string }>;
  article: { id: string; slug: string; status: string } | null;
  book: { id: string; slug: string; status: string } | null;
}

export interface DraftDetail extends DraftSummary {
  content: Prisma.JsonValue;
  contentText: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function mapDraftSummary(record: DraftRecord): DraftSummary {
  return {
    id: record.id,
    type: record.type,
    title: record.title,
    excerpt: record.excerpt,
    coverImageUrl: record.coverImageUrl,
    categoryId: record.categoryId,
    category: record.category,
    wordCount: record.wordCount,
    settings: asRecord(record.settings),
    lastSavedAt: record.lastSavedAt.toISOString(),
    publishedAt: record.publishedAt?.toISOString() ?? null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    tags: Array.isArray(record.tags) ? record.tags.map(({ tag }) => tag) : [],
    article: record.article,
    book: record.book,
  };
}

export function mapDraftDetail(record: DraftRecord): DraftDetail {
  return { ...mapDraftSummary(record), content: record.content, contentText: record.contentText };
}

/**
 * Fetches a draft by ID. If the ID belongs to a published Book or Article
 * instead of a Draft, it dynamically creates/retrieves the linked draft so
 * the editor can open existing content seamlessly.
 *
 * IMPORTANT: For published books, the actual content lives in the Chapter table,
 * not the Book table. We always sync the draft content from the first published
 * chapter to ensure users see the current published version.
 */
async function requireDraft(id: string, userId: string): Promise<DraftRecord> {
  let draft = await editorRepository.findById(id);

  // Fallback: If the ID is not a draft, it might be a published Book or Article.
  if (!draft) {
    // Try to find a Book with this ID
    const book = await prisma.book.findUnique({
      where: { id },
      include: {
        draft: { include: draftInclude },
        chapters: { where: { orderIndex: 0 }, take: 1 },
        tags: { select: { tagId: true } },
      },
    });

    if (book && book.authorId === userId) {
      const firstChapter = book.chapters[0];

      // If the book already has a linked draft
      if (book.draft && !book.draft.deletedAt) {
        const existingDraft = book.draft as DraftRecord;

        // CRITICAL FIX: If the draft content is empty or outdated compared to
        // the published chapter, sync it from the chapter. This handles the case
        // where the user saved a title-only draft, then wrote and published a chapter.
        if (firstChapter && (existingDraft.wordCount === 0 || existingDraft.contentText === "")) {
          await editorRepository.update(existingDraft.id, {
            content: firstChapter.content as Prisma.InputJsonValue,
            contentText: firstChapter.contentText,
            wordCount: firstChapter.wordCount,
            lastSavedAt: new Date(),
          });
          return (await editorRepository.findById(existingDraft.id))!;
        }

        return existingDraft;
      }

      // Otherwise, create a new draft from the first chapter content
      draft = await editorRepository.create({
        authorId: userId,
        type: "BOOK",
        title: book.title,
        content: (firstChapter?.content ?? createEmptyDocument()) as Prisma.InputJsonValue,
        contentText: firstChapter?.contentText ?? "",
        wordCount: firstChapter?.wordCount ?? 0,
        excerpt: book.description,
        coverImageUrl: book.coverImageUrl,
        categoryId: book.categoryId,
        settings: {},
      });

      // Link the new draft to the existing book
      await prisma.book.update({
        where: { id: book.id },
        data: { draftId: draft.id },
      });

      // Copy tags from the book to the draft
      if (book.tags.length > 0) {
        await editorRepository.setTags(
          draft.id,
          book.tags.map((t) => t.tagId),
        );
      }

      return (await editorRepository.findById(draft.id))!;
    }

    // Try to find an Article with this ID
    const article = await prisma.article.findUnique({
      where: { id },
      include: {
        draft: { include: draftInclude },
        tags: { select: { tagId: true } },
      },
    });

    if (article && article.authorId === userId) {
      // If the article already has a linked draft, return it
      if (article.draft && !article.draft.deletedAt) {
        return article.draft as DraftRecord;
      }

      // Otherwise, create a new draft from the article data
      draft = await editorRepository.create({
        authorId: userId,
        type: "ARTICLE",
        title: article.title,
        content: article.content as Prisma.InputJsonValue,
        contentText: article.contentText,
        wordCount: article.wordCount,
        excerpt: article.excerpt,
        coverImageUrl: article.coverImageUrl,
        categoryId: article.categoryId,
        settings: {},
      });

      // Link the new draft to the existing article
      await prisma.article.update({
        where: { id: article.id },
        data: { draftId: draft.id },
      });

      // Copy tags from the article to the draft
      if (article.tags.length > 0) {
        await editorRepository.setTags(
          draft.id,
          article.tags.map((t) => t.tagId),
        );
      }

      return (await editorRepository.findById(draft.id))!;
    }
  }

  if (!draft || draft.deletedAt) throw notFound("Draft not found");
  if (draft.authorId !== userId) throw forbidden();
  return draft;
}

function orderBy(sort: ListDraftsQuery["sort"]): Prisma.DraftOrderByWithRelationInput {
  switch (sort) {
    case "created":
      return { createdAt: "desc" };
    case "title":
      return { title: "asc" };
    default:
      return { updatedAt: "desc" };
  }
}

export async function listDrafts(
  userId: string,
  query: ListDraftsQuery,
): Promise<Paginated<DraftSummary>> {
  const { page, pageSize, skip, take } = getPagination(query);

  const where: Prisma.DraftWhereInput = {
    ...(query.type ? { type: query.type } : {}),
    ...(query.q ? { title: { contains: query.q, mode: "insensitive" } } : {}),
  };

  const [rows, total] = await Promise.all([
    editorRepository.list(userId, where, skip, take, orderBy(query.sort)),
    editorRepository.count(userId, where),
  ]);

  return paginatedResult(rows.map(mapDraftSummary), total, page, pageSize);
}

export async function getDraft(id: string, userId: string): Promise<DraftDetail> {
  return mapDraftDetail(await requireDraft(id, userId));
}

export async function createDraft(userId: string, input: CreateDraftInput): Promise<DraftDetail> {
  const processed = processDocument(input.content ?? createEmptyDocument());

  if (input.categoryId) {
    const category = await contentRepository.findCategoryById(input.categoryId);
    if (!category || !category.isActive) {
      throw conflict("Invalid category", { field: "categoryId" });
    }
  }

  const draft = await editorRepository.create({
    authorId: userId,
    type: input.type,
    title: input.title,
    content: processed.content as unknown as Prisma.InputJsonValue,
    contentText: processed.contentText,
    wordCount: processed.wordCount,
    excerpt: input.excerpt?.trim() || null,
    coverImageUrl: input.coverImageUrl ?? null,
    categoryId: input.categoryId ?? null,
    settings: (input.settings ?? {}) as Prisma.InputJsonValue,
  });

  if (input.tags?.length) {
    const tagIds = await contentRepository.resolveTagIds(input.tags, generateSlug);
    await editorRepository.setTags(draft.id, tagIds);
  }

  return mapDraftDetail((await editorRepository.findById(draft.id))!);
}

export async function updateDraft(
  id: string,
  userId: string,
  input: UpdateDraftInput,
): Promise<DraftDetail> {
  const draft = await requireDraft(id, userId);

  if (input.expectedUpdatedAt) {
    const expected = new Date(input.expectedUpdatedAt).getTime();
    if (Number.isFinite(expected) && expected !== draft.updatedAt.getTime()) {
      throw conflict("This draft was modified elsewhere. Reload to continue.", {
        updatedAt: draft.updatedAt.toISOString(),
      });
    }
  }

  const processed = input.content !== undefined ? processDocument(input.content) : null;

  if (input.categoryId) {
    const category = await contentRepository.findCategoryById(input.categoryId);
    if (!category || !category.isActive) {
      throw conflict("Invalid category", { field: "categoryId" });
    }
  }

  await editorRepository.update(id, {
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(processed
      ? {
          content: processed.content as unknown as Prisma.InputJsonValue,
          contentText: processed.contentText,
          wordCount: processed.wordCount,
        }
      : {}),
    ...(input.excerpt !== undefined ? { excerpt: input.excerpt?.trim() || null } : {}),
    ...(input.coverImageUrl !== undefined ? { coverImageUrl: input.coverImageUrl } : {}),
    ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
    ...(input.settings !== undefined
      ? { settings: { ...asRecord(draft.settings), ...input.settings } as Prisma.InputJsonValue }
      : {}),
    lastSavedAt: new Date(),
  });

  if (input.tags !== undefined) {
    const tagIds = await contentRepository.resolveTagIds(input.tags, generateSlug);
    await editorRepository.setTags(id, tagIds);
  }

  return mapDraftDetail((await editorRepository.findById(id))!);
}

export async function deleteDraft(id: string, userId: string): Promise<void> {
  await requireDraft(id, userId);
  await editorRepository.softDelete(id);
}

export async function duplicateDraft(id: string, userId: string): Promise<DraftDetail> {
  const draft = await requireDraft(id, userId);

  const copy = await editorRepository.create({
    authorId: userId,
    type: draft.type,
    title: `${draft.title} (copy)`.slice(0, 200),
    content: draft.content as Prisma.InputJsonValue,
    contentText: draft.contentText,
    wordCount: draft.wordCount,
    excerpt: draft.excerpt,
    coverImageUrl: draft.coverImageUrl,
    categoryId: draft.categoryId,
    settings: draft.settings as Prisma.InputJsonValue,
  });

  const tagIds = draft.tags.map(({ tag }) => tag.id);
  if (tagIds.length) await editorRepository.setTags(copy.id, tagIds);

  return mapDraftDetail((await editorRepository.findById(copy.id))!);
}

export async function setDraftTags(
  id: string,
  userId: string,
  tags: string[],
): Promise<DraftDetail> {
  await requireDraft(id, userId);
  const tagIds = await contentRepository.resolveTagIds(tags, generateSlug);
  await editorRepository.setTags(id, tagIds);
  return mapDraftDetail((await editorRepository.findById(id))!);
}

export async function snapshotDraft(id: string, userId: string, note?: string) {
  const draft = await requireDraft(id, userId);
  return createSnapshot(draft, userId, note);
}

export async function restoreDraftVersion(id: string, version: number, userId: string) {
  return mapDraftDetail(await restoreVersion(id, version, userId));
}

export async function publishDraft(
  input: PublishDraftInput,
  userId: string,
  permissions: string[],
) {
  await requireDraft(input.draftId, userId);
  return publishDraftToContent(input, { userId, permissions });
}
