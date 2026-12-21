import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { idParamSchema, parseParams, parseQuery } from "@/server/core/validation";
import { listDistributionsSchema } from "@/server/collaboration/collaboration-revenue.schemas";
import { listDistributions } from "@/server/collaboration/revenue-share.service";

type Params = { id: string };

export const GET = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const query = parseQuery(req, listDistributionsSchema);
    const result = await listDistributions(id, auth!.userId, query);
    return paginated(result.items, result.meta);
  },
  { auth: true },
);
