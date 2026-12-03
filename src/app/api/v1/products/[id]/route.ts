import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams } from "@/server/core/validation";
import { getProduct } from "@/server/marketplace/product.service";

type Params = { id: string };

export const GET = withApi<Params>(async (_req: NextRequest, { params }) => {
  const { id } = parseParams(params, idParamSchema);
  return ok({ product: await getProduct(id) });
});
