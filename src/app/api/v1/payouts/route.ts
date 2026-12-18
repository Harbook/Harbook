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
  userId: z.string().min(1).max(64).optional(),
});

/**
 * CHANGE (privacy + dynamic-gateways): delegates to listPayouts so this legacy
 * path and /wallet/payouts share one scoping rule. The inline `where` only
 * filtered by user when `mine=true`, leaking every seller's payouts otherwise.
 *
 * `providerReference` is the provider-agnostic alias of the legacy transfer id.
 */
export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, querySchema);
    const result = await listPayouts(query, {
      userId: auth!.userId,
      permissions: auth!.permissions,
    });

    const items = result.items.map((payout) => ({
      ...payout,
      providerReference: payout.stripeTransferId,
    }));

    return paginated(items, result.meta);
  },
  { auth: true },
);
