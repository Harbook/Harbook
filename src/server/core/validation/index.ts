import { z } from "zod";
import {
  badRequest,
  payloadTooLarge,
  unsupportedMediaType,
  validationError,
} from "@/server/core/errors";
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  SLUG_MAX_LENGTH,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  USERNAME_REGEX,
} from "@/config/constants";

export { z };

const DEFAULT_MAX_BODY_BYTES = 2_000_000; // 2 MB (editor documents can be large)

/**
 * Parse and validate a JSON request body against a Zod schema.
 *
 * Returns the schema's **output** type (`z.infer<TSchema>` = `z.output<TSchema>`),
 * so defaults declared with `.default(...)` are reflected in the result — e.g.
 * `access: accessTierSchema.default("FREE")` yields `access: "FREE" | "PAID" | "SUBSCRIBERS"`
 * (required) instead of an optional field.
 */
export async function parseBody<TSchema extends z.ZodTypeAny>(
  req: Request,
  schema: TSchema,
  options: { maxBytes?: number } = {},
): Promise<z.infer<TSchema>> {
  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    throw unsupportedMediaType("Expected application/json body");
  }

  const text = await req.text();
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BODY_BYTES;
  if (text.length > maxBytes) {
    throw payloadTooLarge(`Body exceeds ${maxBytes} bytes`);
  }

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw badRequest("Invalid JSON body");
  }

  return parseWith(schema, json);
}

/** Parse and validate URL search params. */
export function parseQuery<TSchema extends z.ZodTypeAny>(
  req: Request,
  schema: TSchema,
): z.infer<TSchema> {
  const params = Object.fromEntries(new URL(req.url).searchParams.entries());
  return parseWith(schema, params);
}

/** Parse and validate route params (already awaited from Next 15's Promise). */
export function parseParams<TSchema extends z.ZodTypeAny>(
  params: unknown,
  schema: TSchema,
): z.infer<TSchema> {
  return parseWith(schema, params);
}

function parseWith<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  value: unknown,
): z.infer<TSchema> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw validationError(result.error.flatten().fieldErrors);
  }
  // `safeParse` returns `z.output<TSchema>` (= `z.infer<TSchema>`) at runtime,
  // but its declared type is `SafeParseReturnType<Input, Output>`. The cast
  // is safe because we only return `result.data` from the success branch.
  return result.data as z.infer<TSchema>;
}

// ----------------------------- Shared schemas -----------------------------

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
  sort: z.string().max(50).optional(),
  order: z.enum(["asc", "desc"]).default("desc"),
});

export const idParamSchema = z.object({
  id: z.string().min(1).max(64),
});

export const slugParamSchema = z.object({
  slug: z
    .string()
    .max(SLUG_MAX_LENGTH)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Invalid slug"),
});

export const usernameParamSchema = z.object({
  username: z.string().min(USERNAME_MIN_LENGTH).max(USERNAME_MAX_LENGTH).regex(USERNAME_REGEX),
});

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Invalid email address")
  .max(254);

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `At least ${PASSWORD_MIN_LENGTH} characters`)
  .max(PASSWORD_MAX_LENGTH)
  .regex(/[a-zA-Z]/, "Must contain a letter")
  .regex(/\d/, "Must contain a number");

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(USERNAME_MIN_LENGTH)
  .max(USERNAME_MAX_LENGTH)
  .regex(USERNAME_REGEX, "Only lowercase letters, numbers and underscores");

export const localeSchema = z.enum(["en", "ar"]);