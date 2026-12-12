import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { listPlans } from "@/server/subscriptions/plans.service";

const querySchema = paginationQuerySchema.extend({
  activeOnly: z.coerce.boolean().optional(),
});

/** Public list for the pricing page + authenticated list for the admin. */
export const GET = withApi(async (req: NextRequest, { auth }) => {
  const query = parseQuery(req, querySchema);
  const isAdmin = auth?.permissions.includes("admin:finance") === true;
  const result = await listPlans({
    ...query,
    activeOnly: isAdmin ? query.activeOnly : true,
  });
  return paginated(result.items, result.meta);
});
