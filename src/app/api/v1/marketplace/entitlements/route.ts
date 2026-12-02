import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseQuery, z } from "@/server/core/validation";
import { notFound } from "@/server/core/errors";
import { marketplaceRepository } from "@/server/marketplace/marketplace.repository";
import { hasEntitlement } from "@/server/content/entitlement.service";
import { idParamSchema } from "@/server/core/validation";

const querySchema = z.object({ productId: z.string().min(1).max(64) });

/**
 * Quick check used by marketplace cards to show "Buy" vs "Owned" vs "Read".
 * Does not leak which specific users own anything — returns only the viewer's state.
 */
export const GET = withApi(async (req: NextRequest, { auth }) => {
  const { productId } = parseQuery(req, querySchema);
  const product = await marketplaceRepository.findProductById(productId);
  if (!product) throw notFound("Product not found");

  const targetId = product.article?.id ?? product.book?.id;
  const targetType = product.article ? "ARTICLE" : "BOOK";
  if (!targetId) throw notFound("Product target not found");

  if (!auth) {
    return ok({ owned: false, author: false, targetType, targetId });
  }

  const author = auth.userId === product.sellerId;
  const owned = author ? true : await hasEntitlement(auth.userId, targetType, targetId);

  return ok({ owned, author, targetType, targetId });
});

// Keep the `idParamSchema` import alive for routes that destructure params via it.
export { idParamSchema };