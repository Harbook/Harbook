import type { Prisma } from "@prisma/client";
import {
  contentRepository,
  type ChapterRecord,
  type ChapterMetaRecord,
} from "@/server/content/content.repository";
import { canManage, countWords, type ViewerContext } from "@/server/content/content.service";
import { mapChapterMeta } from "@/server/content/content-access.service";
import type {
  CreateChapterInput,
  ListChaptersQuery,
  UpdateChapterInput,
} from "@/server/content/content.schema";
import { badRequest, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { generateSlug } from "@/lib/utils";
import type { Paginated } from "@/types/api.types";

async function uniqueChapterSlug(
  bookId: string,
  base: string,
  excludeId?: string,
): Promise<string> {
  const root = generateSlug(base) || generateSlug("chapter", true);
  if (!(await contentRepository.chapterSlugTaken(bookId, root, excludeId))) return root;
  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = generateSlug(`${base}-${attempt + 1}`);
    if (!(await contentRepository.chapterSlugTaken(bookId, candidate, excludeId))) return candidate;
  }
  return generateSlug(base, true);
}

async function requireBook(bookId: string, viewer: ViewerContext) {
  const book = await contentRepository.findBookById(bookId);
  if (!book) throw notFound("Book not found");
  if (!canManage(viewer, book.authorId)) throw forbidden();
  return book;
}

export async function listChapters(
  query: ListChaptersQuery,
  viewer: ViewerContext,
): Promise<Paginated<ReturnType<typeof mapChapterMeta>>> {
  const book = await contentRepository.findBookById(query.bookId);
  if (!book) throw notFound("Book not found");

  const manage = canManage(viewer, book.authorId);
  if (!manage && book.status !== "PUBLISHED") throw notFound("Book not found");

  const { page, pageSize, skip, take } = getPagination(query);
  const where: Prisma.ChapterWhereInput = manage
    ? query.status
      ? { status: query.status }
      : {}
    : { status: "PUBLISHED" };

  const [rows, total] = await Promise.all([
    contentRepository.listChapters(query.bookId, where, skip, take),
    contentRepository.countChapters(query.bookId, where),
  ]);

  return paginatedResult(rows.map(mapChapterMeta), total, page, pageSize);
}

export async function createChapter(
  input: CreateChapterInput,
  viewer: ViewerContext,
): Promise<ReturnType<typeof mapChapterMeta>> {
  await requireBook(input.bookId, viewer);

  const contentText = input.contentText ?? "";
  const orderIndex = input.orderIndex ?? (await contentRepository.nextChapterOrder(input.bookId));
  const slug = await uniqueChapterSlug(input.bookId, input.slug ?? input.title);

  const record = await contentRepository.createChapter({
    bookId: input.bookId,
    title: input.title,
    slug,
    orderIndex,
    content: (input.content ?? {}) as Prisma.InputJsonValue,
    contentText,
    wordCount: countWords(contentText),
    isFreePreview: input.isFreePreview,
    status: "DRAFT",
  });

  await contentRepository.syncBookWordCount(input.bookId);
  return mapChapterMeta(record);
}

export async function updateChapter(
  id: string,
  input: UpdateChapterInput,
  viewer: ViewerContext,
): Promise<ReturnType<typeof mapChapterMeta>> {
  // CHANGE (access-control): unlike list/delete, an update genuinely needs the
  // stored body — `input.contentText ?? existing.contentText` keeps the current
  // text when the author edits only the title or the preview flag. So this one
  // path uses the full lookup; list queries stay on chapterSafeSelect.
  const existing = await contentRepository.findChapterById(id);
  if (!existing) throw notFound("Chapter not found");
  await requireBook(existing.bookId, viewer);

  const contentText = input.contentText ?? existing.contentText;
  const slug =
    input.slug && input.slug !== existing.slug
      ? await uniqueChapterSlug(existing.bookId, input.slug, id)
      : existing.slug;

  if (input.orderIndex !== undefined && input.orderIndex !== existing.orderIndex) {
    const clash = await contentRepository.listChapters(
      existing.bookId,
      { orderIndex: input.orderIndex },
      0,
      1,
    );
    if (clash.length > 0 && clash[0]!.id !== id) {
      throw badRequest("Another chapter already uses this position", { field: "orderIndex" });
    }
  }

  const record = await contentRepository.updateChapter(id, {
    ...(input.title !== undefined ? { title: input.title } : {}),
    slug,
    ...(input.content !== undefined ? { content: input.content as Prisma.InputJsonValue } : {}),
    ...(input.contentText !== undefined ? { contentText, wordCount: countWords(contentText) } : {}),
    ...(input.isFreePreview !== undefined ? { isFreePreview: input.isFreePreview } : {}),
    ...(input.orderIndex !== undefined ? { orderIndex: input.orderIndex } : {}),
  });

  await contentRepository.syncBookWordCount(existing.bookId);
  return mapChapterMeta(record);
}

export async function deleteChapter(id: string, viewer: ViewerContext): Promise<void> {
  // CHANGE (access-control): metadata-only lookup — deletion needs `bookId` to
  // re-sync the word count and close the order gap; the body is never read.
  const existing = await contentRepository.findChapterMeta(id);
  if (!existing) throw notFound("Chapter not found");
  await requireBook(existing.bookId, viewer);

  await contentRepository.deleteChapter(id, existing.bookId);
  await contentRepository.syncBookWordCount(existing.bookId);
}

export async function reorderChapters(
  bookId: string,
  chapterIds: string[],
  viewer: ViewerContext,
): Promise<Array<ReturnType<typeof mapChapterMeta>>> {
  await requireBook(bookId, viewer);

  const existing = await contentRepository.listChapters(bookId, {}, 0, 1000);
  const existingIds = new Set(existing.map((chapter) => chapter.id));

  if (chapterIds.length !== existing.length || chapterIds.some((id) => !existingIds.has(id))) {
    throw badRequest("chapterIds must contain every chapter of the book exactly once");
  }

  await contentRepository.reorderChapters(bookId, chapterIds);
  const rows = await contentRepository.listChapters(bookId, {}, 0, 1000);
  return rows.map(mapChapterMeta);
}

export type { ChapterRecord, ChapterMetaRecord };
