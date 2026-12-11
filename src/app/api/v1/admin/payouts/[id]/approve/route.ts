import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { approvePayout } from "@/server/wallet/payout.service";

type Params = { id: string };

const schema = z.object({
  adminNote: z.string().max(500).nullish(),
});

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const { adminNote } = await parseBody(req, schema);
    const payout = await approvePayout(id, adminNote ?? null, { id: auth!.userId });
    return ok({ payout });
  },
  {
    auth: true,
    permissions: ["admin:finance"],
    rateLimit: { limit: 20, windowSeconds: 60, name: "admin:payouts:approve" },
  },
);
