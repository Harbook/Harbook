import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { refundOrder } from "@/server/marketplace/order.service";

type Params = { id: string };

const schema = z.object({
  amountCents: z.coerce.number().int().min(1).optional(),
});

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const { amountCents } = await parseBody(req, schema);
    const order = await refundOrder(
      id,
      { userId: auth!.userId, permissions: auth!.permissions },
      amountCents,
    );
    return ok({ order });
  },
  { auth: true, rateLimit: { limit: 5, windowSeconds: 60, name: "orders:refund" } },
);
