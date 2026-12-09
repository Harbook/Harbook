import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { listLedgerEntries } from "@/server/wallet/ledger.service";

const querySchema = paginationQuerySchema.extend({
  walletId: z.string().min(1).max(64).optional(),
  type: z
    .enum(["SALE", "FEE", "REFUND", "PAYOUT_HOLD", "PAYOUT_RELEASE", "PAYOUT", "ADJUSTMENT"])
    .optional(),
  referenceType: z.string().max(64).optional(),
  referenceId: z.string().max(64).optional(),
});

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, querySchema);
    const result = await listLedgerEntries(query, { userId: auth!.userId });
    return paginated(result.items, result.meta);
  },
  { auth: true },
);
