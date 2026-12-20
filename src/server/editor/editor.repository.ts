import { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";

export const draftInclude = {
  tags: { select: { tag: { select: { id: true, slug: true, name: true } } } },
  article: { select: { id: true, slug: true, status: true } },
  book: { select: { id: true, slug: true, status: true } },
  category: { select: { id: true, slug: true, name: true } },
} satisfies Prisma.DraftInclude;

export type DraftRecord = Prisma.DraftGetPayload<{ include: typeof draftInclude }>;

export const editorRepository = {
  list(
    authorId: string,
    where: Prisma.DraftWhereInput,
    skip: number,
    take: number,
    orderBy: Prisma.DraftOrderByWithRelationInput,
  ) {
    return prisma.draft.findMany({
      where: { ...where, authorId, deletedAt: null },
      skip,
      take,
      orderBy,
      include: draftInclude,
    });
  },

  count(authorId: string, where: Prisma.DraftWhereInput) {
    return prisma.draft.count({ where: { ...where, authorId, deletedAt: null } });
  },

  findById(id: string): Promise<DraftRecord | null> {
    return prisma.draft.findUnique({ where: { id }, include: draftInclude });
  },

  create(data: Prisma.DraftUncheckedCreateInput): Promise<DraftRecord> {
    return prisma.draft.create({ data, include: draftInclude });
  },

  update(id: string, data: Prisma.DraftUncheckedUpdateInput): Promise<DraftRecord> {
    return prisma.draft.update({ where: { id }, data, include: draftInclude });
  },

  async softDelete(id: string): Promise<void> {
    await prisma.draft.update({ where: { id }, data: { deletedAt: new Date() } });
  },

  async setTags(draftId: string, tagIds: string[]): Promise<void> {
    await prisma.$transaction([
      prisma.draftTag.deleteMany({ where: { draftId } }),
      prisma.draftTag.createMany({
        data: tagIds.map((tagId) => ({ draftId, tagId })),
        skipDuplicates: true,
      }),
    ]);
  },

  // ----------------------------- Versions -----------------------------

  async maxVersion(draftId: string): Promise<number> {
    const aggregate = await prisma.draftVersion.aggregate({
      where: { draftId },
      _max: { version: true },
    });
    return aggregate._max.version ?? 0;
  },

  createVersion(data: Prisma.DraftVersionUncheckedCreateInput) {
    return prisma.draftVersion.create({ data });
  },

  findVersion(draftId: string, version: number) {
    return prisma.draftVersion.findUnique({
      where: { draftId_version: { draftId, version } },
    });
  },

  listVersions(draftId: string, skip: number, take: number) {
    return prisma.draftVersion.findMany({
      where: { draftId },
      skip,
      take,
      orderBy: { version: "desc" },
      select: {
        id: true,
        version: true,
        wordCount: true,
        note: true,
        createdAt: true,
        createdBy: { select: { id: true, username: true, name: true, avatarUrl: true } },
      },
    });
  },

  countVersions(draftId: string) {
    return prisma.draftVersion.count({ where: { draftId } });
  },

  async pruneVersions(draftId: string, keep: number): Promise<number> {
    const stale = await prisma.draftVersion.findMany({
      where: { draftId },
      orderBy: { version: "desc" },
      skip: keep,
      select: { id: true },
    });
    if (stale.length === 0) return 0;

    const result = await prisma.draftVersion.deleteMany({
      where: { id: { in: stale.map((row) => row.id) } },
    });
    return result.count;
  },
};
