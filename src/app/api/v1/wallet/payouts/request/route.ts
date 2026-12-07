import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created } from "@/server/core/response";
import { parseBody, z } from "@/server/core/validation";
import { requestPayout } from "@/server/wallet/payout.service";

const schema = z.object({
  walletId: z.string().min(1).max(64),
  amountCents: z.coerce.number().int().min(1),
});

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, schema);
    const payout = await requestPayout(input, {
      userId: auth!.userId,
      permissions: auth!.permissions,
    });
    return created({ payout });
  },
  { auth: true, rateLimit: { limit: 10, windowSeconds: 60, name: "wallet:payouts:request" } },
);
