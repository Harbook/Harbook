import { z } from "zod";
import { EXCERPT_MAX_LENGTH, TITLE_MAX_LENGTH } from "@/config/constants";
import { paginationQuerySchema } from "@/server/core/validation";

export const draftTypeSchema = z.enum(["ARTICLE", "BOOK", "POST"]);

const tiptapDocument = z.record(z.unknown());

const tagListSchema = z
  .array(z.string().trim().min(1).max(40))
  .max(10)
  .transform((tags) => Array.from(new Set(tags.map((tag) => tag.toLowerCase()))));

const draftFields = {
  title: z.string().trim().min(1).max(TITLE_MAX_LENGTH),
  content: tiptapDocument,
  excerpt: z.string().trim().max(EXCERPT_MAX_LENGTH).nullish(),
  coverImageUrl: z.string().url().nullish(),
  categoryId: z.string().min(1).max(64).nullish(),
  settings: z.record(z.unknown()).optional(),
  tags: tagListSchema.optional(),
};

export const createDraftSchema = z.object({
  type: draftTypeSchema.default("ARTICLE"),
  title: z.string().trim().min(1).max(TITLE_MAX_LENGTH).default("Untitled"),
  content: tiptapDocument.optional(),
  excerpt: z.string().trim().max(EXCERPT_MAX_LENGTH).nullish(),
  coverImageUrl: z.string().url().nullish(),
  categoryId: z.string().min(1).max(64).nullish(),
  settings: z.record(z.unknown()).optional(),
  tags: tagListSchema.optional(),
});

export const updateDraftSchema = z
  .object({
    ...draftFields,
    title: draftFields.title.optional(),
    content: draftFields.content.optional(),
    /** Optimistic concurrency: the updatedAt the client last saw. */
    expectedUpdatedAt: z.string().datetime().optional(),
  })
  .partial();

export const autosaveSchema = z.object({
  content: tiptapDocument,
  title: z.string().trim().min(1).max(TITLE_MAX_LENGTH).optional(),
  expectedUpdatedAt: z.string().datetime().optional(),
});

export const snapshotSchema = z.object({
  note: z.string().trim().max(200).optional(),
});

export const restoreVersionSchema = z.object({
  version: z.coerce.number().int().min(1).max(1_000_000),
});

export const draftTagsSchema = z.object({ tags: tagListSchema });

export const listDraftsQuerySchema = paginationQuerySchema.extend({
  type: draftTypeSchema.optional(),
  q: z.string().trim().max(120).optional(),
  sort: z.enum(["updated", "created", "title"]).default("updated"),
});

export const listVersionsQuerySchema = paginationQuerySchema;

export type CreateDraftInput = z.infer<typeof createDraftSchema>;
export type UpdateDraftInput = z.infer<typeof updateDraftSchema>;
export type AutosaveInput = z.infer<typeof autosaveSchema>;
export type ListDraftsQuery = z.infer<typeof listDraftsQuerySchema>;
export type DraftTypeValue = z.infer<typeof draftTypeSchema>;
