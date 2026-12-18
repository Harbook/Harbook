import { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";

export const authorSelect = {
  id: true,
  username: true,
  name: true,
  avatarUrl: true,
} as const;

export const categorySelect = {
  id: true,
  slug: true,
  name: true,
} as const;

export const articleInclude = {
  author: { select: authorSelect },
  category: { select: categorySelect },
  tags: { select: { tag: { select: { id: true, slug: true, name: true } } } },
} satisfies Prisma.ArticleInclude;

export const bookInclude = {
  author: { select: authorSelect },
  category: { select: categorySelect },
  tags: { select: { tag: { select: { id: true, slug: true, name: true } } } },
  chapters: {
    orderBy: { orderIndex: "asc" },
    select: {
      id: true,
      slug: true,
      title: true,
      orderIndex: true,
      status: true,
      isFreePreview: true,
      wordCount: true,
      publishedAt: true,
    },
  },
} satisfies Prisma.BookInclude;

const chapterBookSelect = {
  id: true,
  authorId: true,
  slug: true,
  title: true,
  status: true,
  access: true,
  priceCents: true,
  currencyCode: true,
} as const;

/**
 * CHANGE (access-control + performance): list queries must never pull the body.
 * `include` fetched every Chapter column, including the full Tiptap `content`
 * JSON and `contentText`, for chapters whose metadata is all the caller needs.
 * A safe select removes the leak surface and cuts the payload dramatically.
 */
export const chapterSafeSelect = {
  id: true,
  bookId: true,
  orderIndex: true,
  title: true,
  slug: true,
  status: true,
  isFreePreview: true,
  wordCount: true,
  publishedAt: true,
  createdAt: true,
  updatedAt: true,
  book: { select: chapterBookSelect },
} satisfies Prisma.ChapterSelect;

/** Full row — ONLY for getReadableChapter, which decides what to return. */
export const chapterInclude = {
  book: { select: chapterBookSelect },
} satisfies Prisma.ChapterInclude;

export type ArticleRecord = Prisma.ArticleGetPayload<{ include: typeof articleInclude }>;
export type BookRecord = Prisma.BookGetPayload<{ include: typeof bookInclude }>;
export type ChapterRecord = Prisma.ChapterGetPayload<{ include: typeof chapterInclude }>;
export type ChapterMetaRecord = Prisma.ChapterGetPayload<{ select: typeof chapterSafeSelect }>;

export const contentRepository = {
  // ----------------------------- Articles -----------------------------

  findArticles(
    where: Prisma.ArticleWhereInput,
    skip: number,
    take: number,
    orderBy: Prisma.ArticleOrderByWithRelationInput,
  ) {
    return prisma.article.findMany({ where, skip, take, orderBy, include: articleInclude });
  },

  countArticles(where: Prisma.ArticleWhereInput) {
    return prisma.article.count({ where });
  },

  findArticleById(id: string): Promise<ArticleRecord | null> {
    return prisma.article.findUnique({ where: { id }, include: articleInclude });
  },

  findArticleBySlug(slug: string): Promise<ArticleRecord | null> {
    return prisma.article.findUnique({ where: { slug }, include: articleInclude });
  },

  async articleSlugTaken(slug: string, excludeId?: string): Promise<boolean> {
    const found = await prisma.article.findFirst({
      where: { slug, ...(excludeId ? { NOT: { id: excludeId } } : {}) },
      select: { id: true },
    });
    return found !== null;
  },

  createArticle(data: Prisma.ArticleUncheckedCreateInput): Promise<ArticleRecord> {
    return prisma.article.create({ data, include: articleInclude });
  },

  updateArticle(id: string, data: Prisma.ArticleUncheckedUpdateInput): Promise<ArticleRecord> {
    return prisma.article.update({ where: { id }, data, include: articleInclude });
  },

  async setArticleTags(articleId: string, tagIds: string[]): Promise<void> {
    await prisma.$transaction([
      prisma.articleTag.deleteMany({ where: { articleId } }),
      prisma.articleTag.createMany({
        data: tagIds.map((tagId) => ({ articleId, tagId })),
        skipDuplicates: true,
      }),
    ]);
  },

  async incrementArticleViews(id: string): Promise<void> {
    await prisma.article.update({ where: { id }, data: { viewCount: { increment: 1 } } });
  },

  // ----------------------------- Books -----------------------------

  findBooks(
    where: Prisma.BookWhereInput,
    skip: number,
    take: number,
    orderBy: Prisma.BookOrderByWithRelationInput,
  ) {
    return prisma.book.findMany({ where, skip, take, orderBy, include: bookInclude });
  },

  countBooks(where: Prisma.BookWhereInput) {
    return prisma.book.count({ where });
  },

  findBookById(id: string): Promise<BookRecord | null> {
    return prisma.book.findUnique({ where: { id }, include: bookInclude });
  },

  findBookBySlug(slug: string): Promise<BookRecord | null> {
    return prisma.book.findUnique({ where: { slug }, include: bookInclude });
  },

  async bookSlugTaken(slug: string, excludeId?: string): Promise<boolean> {
    const found = await prisma.book.findFirst({
      where: { slug, ...(excludeId ? { NOT: { id: excludeId } } : {}) },
      select: { id: true },
    });
    return found !== null;
  },

  createBook(data: Prisma.BookUncheckedCreateInput): Promise<BookRecord> {
    return prisma.book.create({ data, include: bookInclude });
  },

  updateBook(id: string, data: Prisma.BookUncheckedUpdateInput): Promise<BookRecord> {
    return prisma.book.update({ where: { id }, data, include: bookInclude });
  },

  async setBookTags(bookId: string, tagIds: string[]): Promise<void> {
    await prisma.$transaction([
      prisma.bookTag.deleteMany({ where: { bookId } }),
      prisma.bookTag.createMany({
        data: tagIds.map((tagId) => ({ bookId, tagId })),
        skipDuplicates: true,
      }),
    ]);
  },

  async incrementBookViews(id: string): Promise<void> {
    await prisma.book.update({ where: { id }, data: { viewCount: { increment: 1 } } });
  },

  async syncBookWordCount(bookId: string): Promise<number> {
    const aggregate = await prisma.chapter.aggregate({
      where: { bookId },
      _sum: { wordCount: true },
    });
    const wordCount = aggregate._sum.wordCount ?? 0;
    await prisma.book.update({ where: { id: bookId }, data: { wordCount } });
    return wordCount;
  },

  // ----------------------------- Chapters -----------------------------

  /**
   * CHANGE (access-control): full row on purpose — getReadableChapter needs the
   * body to decide whether to hand it back. Callers that only want metadata
   * must use listChapters / findChapterMeta instead.
   */
  findChapterById(id: string): Promise<ChapterRecord | null> {
    return prisma.chapter.findUnique({ where: { id }, include: chapterInclude });
  },

  /** Metadata-only lookup for list/update paths. */
  findChapterMeta(id: string) {
    return prisma.chapter.findUnique({ where: { id }, select: chapterSafeSelect });
  },

  findChapterBySlug(bookId: string, slug: string): Promise<ChapterRecord | null> {
    return prisma.chapter.findUnique({
      where: { bookId_slug: { bookId, slug } },
      include: chapterInclude,
    });
  },

  listChapters(bookId: string, where: Prisma.ChapterWhereInput, skip: number, take: number) {
    return prisma.chapter.findMany({
      where: { ...where, bookId },
      skip,
      take,
      orderBy: { orderIndex: "asc" },
      select: chapterSafeSelect,
    });
  },

  countChapters(bookId: string, where: Prisma.ChapterWhereInput) {
    return prisma.chapter.count({ where: { ...where, bookId } });
  },

  async nextChapterOrder(bookId: string): Promise<number> {
    const aggregate = await prisma.chapter.aggregate({
      where: { bookId },
      _max: { orderIndex: true },
    });
    return (aggregate._max.orderIndex ?? -1) + 1;
  },

  async chapterSlugTaken(bookId: string, slug: string, excludeId?: string): Promise<boolean> {
    const found = await prisma.chapter.findFirst({
      where: { bookId, slug, ...(excludeId ? { NOT: { id: excludeId } } : {}) },
      select: { id: true },
    });
    return found !== null;
  },

  createChapter(data: Prisma.ChapterUncheckedCreateInput): Promise<ChapterRecord> {
    return prisma.chapter.create({ data, include: chapterInclude });
  },

  updateChapter(id: string, data: Prisma.ChapterUncheckedUpdateInput): Promise<ChapterRecord> {
    return prisma.chapter.update({ where: { id }, data, include: chapterInclude });
  },

  /** Deletes a chapter and closes the gap for the chapters after it only. */
  async deleteChapter(id: string, bookId: string): Promise<void> {
    const target = await prisma.chapter.findUnique({ where: { id }, select: { orderIndex: true } });
    if (!target) return;

    await prisma.$transaction([
      prisma.chapter.delete({ where: { id } }),
      prisma.chapter.updateMany({
        where: { bookId, orderIndex: { gt: target.orderIndex } },
        data: { orderIndex: { decrement: 1 } },
      }),
    ]);
  },

  async reorderChapters(bookId: string, chapterIds: string[]): Promise<void> {
    await prisma.$transaction(async (tx) => {
      // Park rows above the live range to avoid the (bookId, orderIndex) unique clash.
      await tx.chapter.updateMany({
        where: { bookId },
        data: { orderIndex: { increment: 10_000 } },
      });
      for (const [index, id] of chapterIds.entries()) {
        await tx.chapter.update({ where: { id }, data: { orderIndex: index } });
      }
    });
  },

  // ----------------------------- Taxonomy -----------------------------

  listCategories(includeInactive: boolean) {
    return prisma.category.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: {
        parent: { select: categorySelect },
        _count: {
          select: {
            articles: { where: { status: "PUBLISHED" } },
            books: { where: { status: "PUBLISHED" } },
          },
        },
      },
    });
  },

  findCategoryBySlug(slug: string) {
    return prisma.category.findUnique({
      where: { slug },
      include: {
        parent: { select: categorySelect },
        children: {
          where: { isActive: true },
          orderBy: { sortOrder: "asc" },
          select: { ...categorySelect, description: true, coverImageUrl: true },
        },
        _count: {
          select: {
            articles: { where: { status: "PUBLISHED" } },
            books: { where: { status: "PUBLISHED" } },
          },
        },
      },
    });
  },

  async categorySlugTaken(slug: string, excludeId?: string): Promise<boolean> {
    const found = await prisma.category.findFirst({
      where: { slug, ...(excludeId ? { NOT: { id: excludeId } } : {}) },
      select: { id: true },
    });
    return found !== null;
  },

  createCategory(data: Prisma.CategoryUncheckedCreateInput) {
    return prisma.category.create({ data });
  },

  updateCategory(id: string, data: Prisma.CategoryUncheckedUpdateInput) {
    return prisma.category.update({ where: { id }, data });
  },

  async resolveTagIds(names: string[], slugify: (value: string) => string): Promise<string[]> {
    const ids: string[] = [];
    for (const name of names) {
      const slug = slugify(name);
      if (!slug) continue;
      const tag = await prisma.tag.upsert({
        where: { slug },
        update: { usageCount: { increment: 1 } },
        create: { slug, name },
      });
      ids.push(tag.id);
    }
    return ids;
  },

  searchTags(query: string | undefined, limit: number) {
    return prisma.tag.findMany({
      where: query
        ? {
            OR: [
              { name: { contains: query, mode: "insensitive" } },
              { slug: { contains: query, mode: "insensitive" } },
            ],
          }
        : {},
      take: limit,
      orderBy: [{ usageCount: "desc" }, { name: "asc" }],
      select: { id: true, slug: true, name: true, usageCount: true },
    });
  },

  findActiveCurrency(code: string) {
    return prisma.currency.findFirst({
      where: { code, isActive: true },
      select: { code: true, decimals: true },
    });
  },

  findDefaultCurrency() {
    return prisma.currency.findFirst({
      where: { isDefault: true, isActive: true },
      select: { code: true, decimals: true },
    });
  },

  findCategoryById(id: string) {
    return prisma.category.findUnique({ where: { id }, select: { id: true, isActive: true } });
  },
};
