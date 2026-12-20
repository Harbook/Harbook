import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { parseQuery } from "@/server/core/validation";
import { listOpportunitiesSchema } from "@/server/collaboration/collaboration-opportunity.schemas";
import { listPublicOpportunities } from "@/server/collaboration/opportunity-discovery.service";

/** Public, relevance-ranked collaboration opportunities for the Feed. */
export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, listOpportunitiesSchema);
    const result = await listPublicOpportunities(auth?.userId ?? null, query);
    return paginated(result.items, result.meta);
  },
  { auth: false },
);
