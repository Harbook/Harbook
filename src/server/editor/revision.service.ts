import { Prisma } from "@prisma/client";
import { MAX_DRAFT_VERSIONS } from "@/config/constants";
import { forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { editorRepository, type DraftRecord } from "@/server/editor/editor.repository";
import type { PaginationQuery } from "@/types/api.types";

export interface VersionMeta {
  id: string;
  version: number;
  wordCount: number;
  note: string | null;
  createdAt: string;
  createdBy: { id: string; username: string; name: string | null; avatarUrl: string | null } | null;
}

function assertOwner(draft: DraftRecord | null, userId: string): DraftRecord {
  if (!draft || draft.deletedAt) throw notFound("Draft not found");
  if (draft.authorId !== userId) throw forbidden();
  return draft;
}

export async function createSnapshot(
  draft: DraftRecord,
  userId: string,
  note?: string,
): Promise<VersionMeta> {
  const version = (await editorRepository.maxVersion(draft.id)) + 1;

  const created = await editorRepository.createVersion({
    draftId: draft.id,
    version,
    content: draft.content as Prisma.InputJsonValue,
    contentText: draft.contentText,
    wordCount: draft.wordCount,
    note: note?.trim() || null,
    createdById: userId,
  });

  await editorRepository.pruneVersions(draft.id, MAX_DRAFT_VERSIONS);

  return {
    id: created.id,
    version: created.version,
    wordCount: created.wordCount,
    note: created.note,
    createdAt: created.createdAt.toISOString(),
    createdBy: null,
  };
}

export async function listVersions(draftId: string, userId: string, query: PaginationQuery) {
  const draft = assertOwner(await editorRepository.findById(draftId), userId);
  const { page, pageSize, skip, take } = getPagination(query);

  const [rows, total] = await Promise.all([
    editorRepository.listVersions(draft.id, skip, take),
    editorRepository.countVersions(draft.id),
  ]);

  return paginatedResult<VersionMeta>(
    rows.map((row) => ({
      id: row.id,
      version: row.version,
      wordCount: row.wordCount,
      note: row.note,
      createdAt: row.createdAt.toISOString(),
      createdBy: row.createdBy,
    })),
    total,
    page,
    pageSize,
  );
}

export async function getVersion(draftId: string, version: number, userId: string) {
  const draft = assertOwner(await editorRepository.findById(draftId), userId);
  const record = await editorRepository.findVersion(draft.id, version);
  if (!record) throw notFound("Version not found");

  return {
    id: record.id,
    version: record.version,
    note: record.note,
    wordCount: record.wordCount,
    content: record.content,
    contentText: record.contentText,
    createdAt: record.createdAt.toISOString(),
  };
}

/** Snapshots the current state first, then restores the requested version. */
export async function restoreVersion(draftId: string, version: number, userId: string) {
  const draft = assertOwner(await editorRepository.findById(draftId), userId);
  const record = await editorRepository.findVersion(draft.id, version);
  if (!record) throw notFound("Version not found");

  await createSnapshot(draft, userId, `Before restoring v${version}`);

  const updated = await editorRepository.update(draft.id, {
    content: record.content as Prisma.InputJsonValue,
    contentText: record.contentText,
    wordCount: record.wordCount,
    lastSavedAt: new Date(),
  });

  return updated;
}
