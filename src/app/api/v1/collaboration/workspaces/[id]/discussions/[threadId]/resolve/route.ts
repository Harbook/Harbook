import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { resolveThreadSchema } from "@/server/collaboration/collaboration-discussion.schemas";
import { resolveThread } from "@/server/collaboration/discussion.service";

type Params = { id: string; threadId: string };
const paramsSchema = idParamSchema.extend({ threadId: z.string().min(1).max(64) });

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id, threadId } = parseParams(params, paramsSchema);
    const { resolved } = await parseBody(req, resolveThreadSchema);
    return ok(await resolveThread(id, auth!.userId, threadId, resolved));
  },
  { auth: true, rateLimit: { limit: 60, windowSeconds: 60, name: "collab:discussion-resolve" } },
);
