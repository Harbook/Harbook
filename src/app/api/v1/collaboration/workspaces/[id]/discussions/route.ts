import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, paginated } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, parseQuery } from "@/server/core/validation";
import {
  createThreadSchema,
  listThreadsSchema,
} from "@/server/collaboration/collaboration-discussion.schemas";
import { createThread, listThreads } from "@/server/collaboration/discussion.service";

type Params = { id: string };

export const GET = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const query = parseQuery(req, listThreadsSchema);
    const result = await listThreads(id, auth!.userId, query);
    return paginated(result.items, result.meta);
  },
  { auth: true },
);

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, createThreadSchema);
    return created(await createThread(id, auth!.userId, input));
  },
  {
    auth: true,
    requireVerifiedEmail: true,
    rateLimit: { limit: 30, windowSeconds: 60, name: "collab:discussion-create" },
  },
);
