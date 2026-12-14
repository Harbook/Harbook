import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, ok } from "@/server/core/response";
import { parseBody, parseQuery, z, paginationQuerySchema } from "@/server/core/validation";
import { createGateway, listGateways, listGatewaysPaginated } from "@/server/payments/gateway.service";
import { invalidateCurrencySupportCache } from "@/server/marketplace/pricing.service";
import { listAdapters } from "@/server/payments/gateway-registry";

/**
 * CHANGE (validation): `z.coerce.boolean()` turns any non-empty string into
 * true, so `?paginated=false` used to return the paginated shape. Parsed as an
 * explicit enum instead — same fix applied to subscriptions/current.
 */
const listQuery = paginationQuerySchema.extend({
  paginated: z
    .enum(["true", "false", "1", "0"])
    .optional()
    .transform((value) => value === "true" || value === "1"),
});

/** Mirrors KEY_PATTERN in gateway.service so a bad key fails here, not there. */
const GATEWAY_KEY_PATTERN = /^[a-z0-9][a-z0-9-_]{1,38}[a-z0-9]$/;
const GATEWAY_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,58}[a-z0-9]$/;

const createSchema = z
  .object({
    key: z
      .string()
      .trim()
      .toLowerCase()
      .regex(GATEWAY_KEY_PATTERN, "Must be lowercase letters, digits, dashes or underscores (3–40 chars)"),
    /**
     * CHANGE (wizard ergonomics): optional. When omitted the handler reuses the
     * key, so the admin only types one identifier for most gateways.
     */
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(GATEWAY_SLUG_PATTERN, "Must be a lowercase URL-safe slug (2–60 chars)")
      .optional(),
    adapter: z.string().trim().min(1).max(40),
    name: z.string().trim().min(1).max(120),
    logoUrl: z.string().url().nullish(),
    description: z.string().max(500).nullish(),
    docsUrl: z.string().url().nullish(),
    mode: z.enum(["SANDBOX", "LIVE"]).default("SANDBOX"),
    isEnabled: z.boolean().default(false),
    isFeatured: z.boolean().default(false),
    supportsPayments: z.boolean().optional(),
    supportsPayouts: z.boolean().optional(),
    supportsSubscriptions: z.boolean().optional(),
    feeType: z.enum(["FREE", "FIXED", "PERCENT", "FIXED_PLUS_PERCENT"]).default("FREE"),
    feeFixedCents: z.coerce.number().int().min(0).default(0),
    feePercentBps: z.coerce.number().int().min(0).max(10_000).default(0),
    /** CHANGE: normalised to uppercase so it matches Currency.code comparisons. */
    feeCurrencyCode: z
      .string()
      .trim()
      .toUpperCase()
      .max(6)
      .nullish(),
    /**
     * CHANGE (money-safety): uppercased and de-duplicated. checkout.service
     * compares `supportedCurrencies` against the product currency in uppercase,
     * so a stored "egp" silently refused every EGP charge.
     */
    supportedCurrencies: z
      .array(z.string().trim().toUpperCase().length(3))
      .max(50)
      .default([])
      .transform((codes) => Array.from(new Set(codes))),
    /**
     * CHANGE (Zod 3): z.record() has no .max(). Bound the key count with a
     * refine so the Json column cannot grow unbounded.
     */
    publicConfig: z
      .record(z.unknown())
      .refine((value) => Object.keys(value).length <= 50, {
        message: "publicConfig may contain at most 50 keys",
      })
      .optional(),
    sortOrder: z.coerce.number().int().min(0).default(0),
    // CHANGE (gateway-console): webhook subscription + charge window.
    webhookEnabled: z.boolean().default(true),
    webhookEvents: z
      .array(z.string().trim().min(1).max(120))
      .max(60)
      .default([])
      .transform((events) => Array.from(new Set(events))),
    minAmountCents: z.coerce.number().int().min(0).nullish(),
    maxAmountCents: z.coerce.number().int().min(0).nullish(),
  })
  /**
   * CHANGE (validation): the amount window is checked here so the error names
   * the offending field, instead of a generic 400 from assertAmountWindow().
   */
  .superRefine((input, ctx) => {
    if (
      input.minAmountCents != null &&
      input.maxAmountCents != null &&
      input.maxAmountCents < input.minAmountCents
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["maxAmountCents"],
        message: "maxAmountCents must be greater than or equal to minAmountCents",
      });
    }

    // A fixed fee in a currency the gateway does not support is always skipped
    // by calcGatewayFee — warn the admin at write time instead of silently.
    if (input.feeType === "FIXED" || input.feeType === "FIXED_PLUS_PERCENT") {
      if (!input.feeCurrencyCode) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["feeCurrencyCode"],
          message: "A fixed fee needs a feeCurrencyCode",
        });
      }
    }
  });

/**
 * Public list (only enabled gateways) + admin paginated list (everything).
 *
 * SECURITY NOTE: this route is intentionally public. `listGateways` filters to
 * `isEnabled` for callers without `admin:finance`, and `listAdapters()` only
 * returns integration *strategies* (rest-api, custom-webhook, manual) — never
 * credentials, never provider-specific rows. The buyer-facing method picker
 * reads the same shape from /payments/methods.
 */
export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, listQuery);
    const isAdmin = auth?.permissions.includes("admin:finance") === true;

    if (query.paginated && isAdmin) {
      const result = await listGatewaysPaginated(query);
      return ok({ gateways: result.items, meta: result.meta, adapters: listAdapters() });
    }

    const gateways = await listGateways({ permissions: auth?.permissions ?? [] });
    return ok({ gateways, adapters: listAdapters() });
  },
  { auth: false },
);

export const POST = withApi(
  async (req: NextRequest) => {
    const input = await parseBody(req, createSchema);

    // CHANGE (TS safety + wizard ergonomics): slug falls back to the key.
    // We read it explicitly so a missing/empty slug never leaks an `unknown`
    // type into createGateway().
    const rawSlug = input.slug;
    const slug =
      typeof rawSlug === "string" && rawSlug.trim() !== ""
        ? rawSlug.trim()
        : input.key;

    const gateway = await createGateway({
      ...input,
      slug,
    });

    // CHANGE (dynamic-gateways): a new gateway can change which currencies are
    // chargeable, so the pricing census must not serve a stale answer.
    invalidateCurrencySupportCache();

    return created({ gateway });
  },
  {
    auth: true,
    permissions: ["admin:finance"],
    rateLimit: { limit: 30, windowSeconds: 60, name: "admin:gateways:create" },
  },
);