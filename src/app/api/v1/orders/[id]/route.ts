import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams } from "@/server/core/validation";
import { getOrder } from "@/server/marketplace/order.service";

type Params = { id: string };

export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const order = await getOrder(id, { userId: auth!.userId, permissions: auth!.permissions });
    return ok({ order });
  },
  { auth: true },
);
