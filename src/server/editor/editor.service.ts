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
    // BULLETPROOF FIX: Ensure tags is ALWAYS an array to prevent .map crashes
    tags: Array.isArray(record.tags) ? record.tags.map(({ tag }) => tag) : [],
    article: record.article,
    book: record.book,
  };
}

export function mapDraftDetail(record: DraftRecord): DraftDetail {
  return { ...mapDraftSummary(record), content: record.content, contentText: record.contentText };
}

/**
 * CHANGE (published-editing): shape of the live published content used to
 * re-hydrate an empty draft (first non-empty chapter for books, body for
 * articles).
 */
interface PublishedSource {
  content: Prisma.JsonValue;
  contentText: string;
  wordCount: number;
}

interface PublishedMeta {
  excerpt: string | null;
  coverImageUrl: string | null;
  categoryId: string | null;
  tagIds: string[];
}

/**
 * CHANGE (published-editing): re-fill an EMPTY draft from the live published
 * source. Runs only when the draft has no text but the published source does,
 * so newer unpublished draft edits are never overwritten. Keeps the same
 * draft id, therefore the version history stays intact.
 */
async function hydrateDraftFromPublished(
  draft: DraftRecord,
  source: PublishedSource | null,
  meta: PublishedMeta,
): Promise<DraftRecord> {
  if (!source) return draft;
  if (draft.contentText.trim().length > 0) return draft;
  if (!source.contentText.trim()) return draft;

  await editorRepository.update(draft.id, {
    content: source.content as Prisma.InputJsonValue,
    contentText: source.contentText,
    wordCount: source.wordCount,
    excerpt: draft.excerpt ?? meta.excerpt,
    coverImageUrl: draft.coverImageUrl ?? meta.coverImageUrl,
    categoryId: draft.categoryId ?? meta.categoryId,
    lastSavedAt: new Date(),
  });

  if (draft.tags.length === 0 && meta.tagIds.length > 0) {
    await editorRepository.setTags(draft.id, meta.tagIds);
  }

  return (await editorRepository.findById(draft.id))!;
}

/**
 * CHANGE (published-editing): resolves any editor id (Draft / Book / Article)
 * into an editable DraftRecord.
 *
 * - Draft id: returned as-is.
 * - Book id: returns the linked draft, or creates one from the first
 *   non-empty published chapter. When `hydrate` is true (read path) an empty
 *   draft is re-filled from the live published content.
 * - Article id: same behaviour using the article body.
 *
 * `hydrate` is false for write paths (autosave / update / delete / publish)
 * so a save is never fighting a re-hydration.
 */
async function resolveDraft(id: string, userId: string, hydrate: boolean): Promise<DraftRecord> {
  const existing = await editorRepository.findById(id);
  if (existing) {
    if (existing.deletedAt) throw notFound("Draft not found");
    if (existing.authorId !== userId) throw forbidden();
    return existing;
  }

  // ---- Book id fallback ----
  const book = await prisma.book.findUnique({
    where: { id },
    include: {
      draft: { include: draftInclude },
      chapters: {
        orderBy: { orderIndex: "asc" },
        select: { id: true, title: true, content: true, contentText: true, wordCount: true },
      },
      tags: { select: { tagId: true } },
    },
  });

  if (book) {
    if (book.authorId !== userId) throw forbidden();

    // Prefer the first chapter that actually contains text.
    const source: PublishedSource | null =
      book.chapters.find((chapter) => chapter.contentText.trim().length > 0) ??
      book.chapters[0] ??
      null;

    const meta: PublishedMeta = {
      excerpt: book.description,
      coverImageUrl: book.coverImageUrl,
      categoryId: book.categoryId,
      tagIds: book.tags.map((t) => t.tagId),
    };

    if (book.draft && !book.draft.deletedAt) {
      const linked = book.draft as DraftRecord;
      return hydrate ? hydrateDraftFromPublished(linked, source, meta) : linked;
    }

    const created = await editorRepository.create({
      authorId: userId,
      type: "BOOK",
      title: book.title,
      content: (source?.content ?? createEmptyDocument()) as Prisma.InputJsonValue,
      contentText: source?.contentText ?? "",
      wordCount: source?.wordCount ?? 0,
      excerpt: book.description,
      coverImageUrl: book.coverImageUrl,
      categoryId: book.categoryId,
      settings: {},
    });

    // Link the new draft to the existing book (no orphan drafts).
    await prisma.book.update({ where: { id: book.id }, data: { draftId: created.id } });
    if (meta.tagIds.length > 0) await editorRepository.setTags(created.id, meta.tagIds);

    return (await editorRepository.findById(created.id))!;
  }

  // ---- Article id fallback ----
  const article = await prisma.article.findUnique({
    where: { id },
    include: {
      draft: { include: draftInclude },
      tags: { select: { tagId: true } },
    },
  });

  if (article) {
    if (article.authorId !== userId) throw forbidden();

    const source: PublishedSource = {
      content: article.content,
      contentText: article.contentText,
      wordCount: article.wordCount,
    };

    const meta: PublishedMeta = {
      excerpt: article.excerpt,
      coverImageUrl: article.coverImageUrl,
      categoryId: article.categoryId,
      tagIds: article.tags.map((t) => t.tagId),
    };

    if (article.draft && !article.draft.deletedAt) {
      const linked = article.draft as DraftRecord;
      return hydrate ? hydrateDraftFromPublished(linked, source, meta) : linked;
    }

    const created = await editorRepository.create({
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

    await prisma.article.update({ where: { id: article.id }, data: { draftId: created.id } });
    if (meta.tagIds.length > 0) await editorRepository.setTags(created.id, meta.tagIds);

    return (await editorRepository.findById(created.id))!;
  }

  throw notFound("Draft not found");
}

/** Write paths: never hydrate, so saves are authoritative. */
async function requireDraft(id: string, userId: string): Promise<DraftRecord> {
  return resolveDraft(id, userId, false);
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

/**
 * CHANGE (published-editing): read path hydrates empty drafts from the live
 * published content, so the editor opens with what readers actually see.
 */
export async function getDraft(id: string, userId: string): Promise<DraftDetail> {
  return mapDraftDetail(await resolveDraft(id, userId, true));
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
