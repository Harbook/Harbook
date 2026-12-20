import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, paginated } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, parseQuery } from "@/server/core/validation";
import {
  createBranchSchema,
  listBranchesSchema,
} from "@/server/collaboration/collaboration-merge.schemas";
import { createBranch, listBranches } from "@/server/collaboration/branch.service";

type Params = { id: string };

export const GET = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const query = parseQuery(req, listBranchesSchema);
    const result = await listBranches(id, auth!.userId, query);
    return paginated(result.items, result.meta);
  },
  { auth: true },
);

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, createBranchSchema);
    return created({ branch: await createBranch(id, auth!.userId, input) });
  },
  {
    auth: true,
    requireVerifiedEmail: true,
    rateLimit: { limit: 30, windowSeconds: 60, name: "collab:branch-create" },
  },
);
