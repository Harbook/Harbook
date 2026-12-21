import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { parseQuery } from "@/server/core/validation";
import { listDistributionsSchema } from "@/server/collaboration/collaboration-revenue.schemas";
import { listAllDistributions } from "@/server/collaboration/revenue-share.service";

export const GET = withApi(
  async (req: NextRequest) => {
    const query = parseQuery(req, listDistributionsSchema);
    const result = await listAllDistributions(query);
    return paginated(result.items, result.meta);
  },
  { auth: true, permissions: ["admin:finance"] },
);
