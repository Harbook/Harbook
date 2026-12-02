import { Prisma } from "@prisma/client";
import { SNAPSHOT_EVERY_N_SAVES } from "@/config/constants";
import { conflict, forbidden, notFound } from "@/server/core/errors";
import { editorRepository } from "@/server/editor/editor.repository";
import { processDocument } from "@/server/editor/document.service";
import { createSnapshot } from "@/server/editor/revision.service";
import type { AutosaveInput } from "@/server/editor/editor.schema";

export interface AutosaveResult {
  draftId: string;
  wordCount: number;
  savedAt: string;
  updatedAt: string;
  snapshotVersion: number | null;
}

function readSaveCount(settings: unknown): number {
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) return 0;
  const value = (settings as Record<string, unknown>).saveCount;
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function toPrismaInputJson(value: unknown): Prisma.InputJsonValue {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    if (value === null) {
      throw new TypeError("Top-level JSON value cannot be null");
    }

    return value;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new TypeError("JSON numbers must be finite");
    }

    return value;
  }

  if (Array.isArray(value)) {
    const result: (Prisma.InputJsonValue | null)[] = [];

    for (const item of value) {
      result.push(item === null ? null : toPrismaInputJson(item));
    }

    return result;
  }

  if (typeof value === "object") {
    const prototype = Object.getPrototypeOf(value);

    if (prototype !== Object.prototype && prototype !== null) {
      throw new TypeError("Document content must contain plain JSON objects");
    }

    const result: { [key: string]: Prisma.InputJsonValue | null } = {};

    for (const [key, item] of Object.entries(value)) {
      if (item === undefined) continue;

      result[key] = item === null ? null : toPrismaInputJson(item);
    }

    return result;
  }

  throw new TypeError(`Unsupported JSON value: ${typeof value}`);
}
/**
 * Server-authoritative autosave: sanitizes the document, recomputes text and
 * word count, detects concurrent edits, and snapshots every N saves.
 */
export async function autosaveDraft(
  draftId: string,
  userId: string,
  input: AutosaveInput,
): Promise<AutosaveResult> {
  const draft = await editorRepository.findById(draftId);
  if (!draft || draft.deletedAt) throw notFound("Draft not found");
  if (draft.authorId !== userId) throw forbidden();

  if (input.expectedUpdatedAt) {
    const expected = new Date(input.expectedUpdatedAt).getTime();
    if (Number.isFinite(expected) && expected !== draft.updatedAt.getTime()) {
      throw conflict("This draft was modified elsewhere. Reload to continue.", {
        updatedAt: draft.updatedAt.toISOString(),
      });
    }
  }

  const processed = processDocument(input.content);
  const saveCount = readSaveCount(draft.settings) + 1;
  const settings = {
    ...(draft.settings && typeof draft.settings === "object" && !Array.isArray(draft.settings)
      ? (draft.settings as Record<string, unknown>)
      : {}),
    saveCount,
  };

  const updated = await editorRepository.update(draftId, {
    content: toPrismaInputJson(processed.content),
    contentText: processed.contentText,
    wordCount: processed.wordCount,
    ...(input.title ? { title: input.title } : {}),
    settings: toPrismaInputJson(settings),
    lastSavedAt: new Date(),
  });

  let snapshotVersion: number | null = null;
  if (saveCount % SNAPSHOT_EVERY_N_SAVES === 0) {
    const snapshot = await createSnapshot(updated, userId, "Autosave");
    snapshotVersion = snapshot.version;
  }

  return {
    draftId: updated.id,
    wordCount: updated.wordCount,
    savedAt: updated.lastSavedAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
    snapshotVersion,
  };
}