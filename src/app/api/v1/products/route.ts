import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, paginated } from "@/server/core/response";
import { paginationQuerySchema, parseBody, parseQuery, z } from "@/server/core/validation";
import { ensureProduct, listProducts } from "@/server/marketplace/product.service";

const querySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  sellerId: z.string().min(1).max(64).optional(),
  mine: z.coerce.boolean().optional(),
  status: z.enum(["DRAFT", "ACTIVE", "PAUSED", "ARCHIVED"]).optional(),
  sort: z.enum(["recent", "popular", "price_asc", "price_desc"]).optional(),
});

const createSchema = z.object({
  targetType: z.enum(["ARTICLE", "BOOK"]),
  targetId: z.string().min(1).max(64),
  priceCents: z.coerce.number().int().min(1),
  currencyCode: z.string().length(3),
  compareAtPriceCents: z.coerce.number().int().min(0).nullish(),
  description: z.string().max(2000).nullish(),
});

export const GET = withApi(async (req: NextRequest, { auth }) => {
  const query = parseQuery(req, querySchema);
  const result = await listProducts(query, {
    userId: auth?.userId ?? null,
    permissions: auth?.permissions ?? [],
  });
  return paginated(result.items, result.meta);
});

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, createSchema);
    const product = await ensureProduct(input, {
      userId: auth!.userId,
      permissions: auth!.permissions,
    });
    return created({ product });
  },
  {
    auth: true,
    permissions: ["marketplace:sell"],
    requireVerifiedEmail: true,
    rateLimit: { limit: 30, windowSeconds: 60, name: "products:create" },
  },
);
