import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { WITHDRAWAL_STATUSES } from "@/config/collaboration";
import { listAdminWithdrawals } from "@/server/collaboration/admin-collaboration.service";

const querySchema = paginationQuerySchema.extend({
  status: z.enum(WITHDRAWAL_STATUSES).optional(),
});

export const GET = withApi(
  async (req: NextRequest) => {
    const query = parseQuery(req, querySchema);
    const result = await listAdminWithdrawals(query);
    return paginated(result.items, result.meta);
  },
  { auth: true, permissions: ["admin:moderation"] },
);
