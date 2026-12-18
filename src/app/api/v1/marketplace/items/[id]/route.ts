import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { badRequest, forbidden, notFound } from "@/server/core/errors";
import { hasPermission } from "@/config/permissions";
import { getProduct } from "@/server/marketplace/product.service";
import { contentRepository } from "@/server/content/content.repository";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("marketplace:item");

type Params = { id: string };

const updateSchema = z.object({
  priceCents: z.coerce.number().int().min(1).optional(),
  currencyCode: z.string().length(3).optional(),
  compareAtPriceCents: z.coerce.number().int().min(0).nullish(),
  description: z.string().max(2000).nullish(),
  status: z.enum(["DRAFT", "ACTIVE", "PAUSED", "ARCHIVED"]).optional(),
});

async function requireOwnedProduct(id: string, viewer: { userId: string; permissions: string[] }) {
  const product = await prisma.product.findUnique({
    where: { id },
    select: { id: true, sellerId: true },
  });
  if (!product) throw notFound("Product not found");
  const isAdmin = hasPermission(viewer.permissions, "admin:marketplace");
  if (product.sellerId !== viewer.userId && !isAdmin) throw forbidden();
  return product;
}

export const GET = withApi<Params>(async (_req: NextRequest, { params }) => {
  const { id } = parseParams(params, idParamSchema);
  return ok({ product: await getProduct(id) });
});

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, updateSchema);
    await requireOwnedProduct(id, { userId: auth!.userId, permissions: auth!.permissions });

    if (input.currencyCode) {
      const currency = await contentRepository.findActiveCurrency(input.currencyCode);
      if (!currency) throw badRequest("Currency is not enabled", { field: "currencyCode" });
    }
    if (input.priceCents !== undefined && input.priceCents <= 0) {
      throw badRequest("Price must be greater than zero", { field: "priceCents" });
    }

    const updated = await prisma.product.update({
      where: { id },
      data: {
        ...(input.priceCents !== undefined ? { priceCents: input.priceCents } : {}),
        ...(input.currencyCode ? { currencyCode: input.currencyCode } : {}),
        ...(input.compareAtPriceCents !== undefined
          ? { compareAtPriceCents: input.compareAtPriceCents }
          : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.status ? { status: input.status } : {}),
        ...(input.status === "ACTIVE" ? { publishedAt: new Date() } : {}),
      },
      select: { id: true, status: true, priceCents: true, currencyCode: true },
    });

    logger.info({ productId: id, actor: auth!.userId, changes: input }, "Product updated");
    return ok({ product: updated });
  },
  {
    auth: true,
    permissions: ["marketplace:sell"],
    rateLimit: { limit: 60, windowSeconds: 60, name: "marketplace:item:update" },
  },
);

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    await requireOwnedProduct(id, { userId: auth!.userId, permissions: auth!.permissions });

    const paidOrders = await prisma.order.count({ where: { productId: id, status: "PAID" } });
    // Products with sales are archived (never hard-deleted) so orders stay intact.
    await prisma.product.update({
      where: { id },
      data: { status: paidOrders > 0 ? "ARCHIVED" : "DRAFT" },
    });

    logger.info({ productId: id, actor: auth!.userId, paidOrders }, "Product delisted");
    return ok({ delisted: true, archived: paidOrders > 0 });
  },
  { auth: true, permissions: ["marketplace:sell"] },
);
