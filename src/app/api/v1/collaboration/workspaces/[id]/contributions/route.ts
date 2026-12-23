import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, paginated } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, parseQuery } from "@/server/core/validation";
import {
  createContributionSchema,
  listContributionsSchema,
} from "@/server/collaboration/collaboration-attribution.schemas";
import {
  createManualContribution,
  listContributions,
} from "@/server/collaboration/contribution.service";

type Params = { id: string };

export const GET = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const query = parseQuery(req, listContributionsSchema);
    const result = await listContributions(id, auth!.userId, query);
    return paginated(result.items, result.meta);
  },
  { auth: true },
);

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, createContributionSchema);
    return created(await createManualContribution(id, auth!.userId, input));
  },
  { auth: true, rateLimit: { limit: 60, windowSeconds: 60, name: "collab:contribution" } },
);
