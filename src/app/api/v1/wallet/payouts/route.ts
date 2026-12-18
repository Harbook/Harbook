import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { listPayouts } from "@/server/wallet/payout.service";

const querySchema = paginationQuerySchema.extend({
  status: z
    .enum(["REQUESTED", "APPROVED", "PROCESSING", "PAID", "REJECTED", "FAILED", "CANCELED"])
    .optional(),
  mine: z.coerce.boolean().optional(),
});

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, querySchema);
    const result = await listPayouts(query, {
      userId: auth!.userId,
      permissions: auth!.permissions,
    });
    return paginated(result.items, result.meta);
  },
  { auth: true },
);
