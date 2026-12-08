import { z } from "zod";
import { EXCERPT_MAX_LENGTH, SLUG_MAX_LENGTH, TITLE_MAX_LENGTH } from "@/config/constants";
import { paginationQuerySchema } from "@/server/core/validation";

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(SLUG_MAX_LENGTH)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Invalid slug");

const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .length(3, "Currency must be a 3-letter ISO code");

const tiptapDocument = z.record(z.unknown());

const priceSchema = z.coerce.number().int().min(0).max(1_000_000_00);

export const accessTierSchema = z.enum(["FREE", "PAID", "SUBSCRIBERS"]);
export const contentStatusSchema = z.enum([
  "DRAFT",
  "UNDER_REVIEW",
  "PUBLISHED",
  "UNPUBLISHED",
  "ARCHIVED",
]);

const tagListSchema = z
  .array(z.string().trim().min(1).max(40))
  .max(10)
  .transform((tags) => Array.from(new Set(tags.map((tag) => tag.toLowerCase()))));

const articleFields = {
  title: z.string().trim().min(1).max(TITLE_MAX_LENGTH),
  slug: slugSchema.optional(),
  excerpt: z.string().trim().max(EXCERPT_MAX_LENGTH).nullish(),
  content: tiptapDocument.optional(),
  contentText: z.string().max(2_000_000).optional(),
  coverImageUrl: z.string().url().nullish(),
  categoryId: z.string().min(1).max(64).nullish(),
  access: accessTierSchema.default("FREE"),
  priceCents: priceSchema.default(0),
  currencyCode: currencySchema.optional(),
  tags: tagListSchema.optional(),
  seoTitle: z.string().trim().max(TITLE_MAX_LENGTH).nullish(),
  seoDescription: z.string().trim().max(EXCERPT_MAX_LENGTH).nullish(),
};

export const createArticleSchema = z.object(articleFields);
export const updateArticleSchema = z
  .object({
    ...articleFields,
    access: accessTierSchema.optional(),
    priceCents: priceSchema.optional(),
  })
  .partial();

const bookFields = {
  title: z.string().trim().min(1).max(TITLE_MAX_LENGTH),
  slug: slugSchema.optional(),
  subtitle: z.string().trim().max(TITLE_MAX_LENGTH).nullish(),
  description: z.string().trim().max(5000).nullish(),
  coverImageUrl: z.string().url().nullish(),
  categoryId: z.string().min(1).max(64).nullish(),
  language: z.string().trim().min(2).max(12).default("en"),
  isbn: z.string().trim().max(32).nullish(),
  access: accessTierSchema.default("FREE"),
  priceCents: priceSchema.default(0),
  currencyCode: currencySchema.optional(),
  tags: tagListSchema.optional(),
};

export const createBookSchema = z.object(bookFields);
export const updateBookSchema = z
  .object({
    ...bookFields,
    access: accessTierSchema.optional(),
    priceCents: priceSchema.optional(),
    language: z.string().trim().min(2).max(12),
  })
  .partial();

const chapterFields = {
  title: z.string().trim().min(1).max(TITLE_MAX_LENGTH),
  slug: slugSchema.optional(),
  content: tiptapDocument.optional(),
  contentText: z.string().max(2_000_000).optional(),
  isFreePreview: z.boolean().default(false),
  orderIndex: z.coerce.number().int().min(0).max(10_000).optional(),
};

export const createChapterSchema = z.object({
  bookId: z.string().min(1).max(64),
  ...chapterFields,
});
export const updateChapterSchema = z
  .object({ ...chapterFields, isFreePreview: z.boolean().optional() })
  .partial();

export const reorderChaptersSchema = z.object({
  bookId: z.string().min(1).max(64),
  chapterIds: z.array(z.string().min(1).max(64)).min(1).max(1000),
});

export const listContentQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  mine: z.coerce.boolean().optional(),
  authorId: z.string().min(1).max(64).optional(),
  categoryId: z.string().min(1).max(64).optional(),
  categorySlug: slugSchema.optional(),
  tag: z.string().trim().max(40).optional(),
  status: contentStatusSchema.optional(),
  access: accessTierSchema.optional(),
  sort: z.enum(["recent", "popular", "title", "oldest"]).default("recent"),
});

export const listChaptersQuerySchema = paginationQuerySchema.extend({
  bookId: z.string().min(1).max(64),
  status: contentStatusSchema.optional(),
});

export const publishDraftSchema = z.object({
  draftId: z.string().min(1).max(64),
  access: accessTierSchema.default("FREE"),
  priceCents: priceSchema.default(0),
  currencyCode: currencySchema.optional(),
  categoryId: z.string().min(1).max(64).nullish(),
  excerpt: z.string().trim().max(EXCERPT_MAX_LENGTH).nullish(),
  coverImageUrl: z.string().url().nullish(),
  tags: tagListSchema.optional(),
});

export const publishContentSchema = z.object({
  targetType: z.enum(["ARTICLE", "BOOK", "CHAPTER"]),
  targetId: z.string().min(1).max(64),
});

export const createCategorySchema = z.object({
  name: z.string().trim().min(1).max(80),
  slug: slugSchema.optional(),
  description: z.string().trim().max(500).nullish(),
  coverImageUrl: z.string().url().nullish(),
  parentId: z.string().min(1).max(64).nullish(),
  sortOrder: z.coerce.number().int().min(0).max(10_000).default(0),
  isActive: z.boolean().default(true),
});

export const updateCategorySchema = createCategorySchema.partial();

export type CreateArticleInput = z.infer<typeof createArticleSchema>;
export type UpdateArticleInput = z.infer<typeof updateArticleSchema>;
export type CreateBookInput = z.infer<typeof createBookSchema>;
export type UpdateBookInput = z.infer<typeof updateBookSchema>;
export type CreateChapterInput = z.infer<typeof createChapterSchema>;
export type UpdateChapterInput = z.infer<typeof updateChapterSchema>;
export type ListContentQuery = z.infer<typeof listContentQuerySchema>;
export type ListChaptersQuery = z.infer<typeof listChaptersQuerySchema>;
export type PublishDraftInput = z.infer<typeof publishDraftSchema>;
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
