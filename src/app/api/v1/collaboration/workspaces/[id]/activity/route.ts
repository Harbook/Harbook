import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import {
  idParamSchema,
  paginationQuerySchema,
  parseParams,
  parseQuery,
} from "@/server/core/validation";
import { listWorkspaceActivity } from "@/server/collaboration/workspace.service";

type Params = { id: string };

export const GET = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const query = parseQuery(req, paginationQuerySchema);
    const result = await listWorkspaceActivity(id, auth!.userId, query);
    return paginated(result.items, result.meta);
  },
  { auth: true },
);
