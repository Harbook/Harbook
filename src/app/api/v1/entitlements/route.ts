import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery } from "@/server/core/validation";
import { listMyEntitlements } from "@/server/content/entitlement.service";

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, paginationQuerySchema);
    const result = await listMyEntitlements(auth!.userId, query);
    return paginated(result.items, result.meta);
  },
  { auth: true },
);
