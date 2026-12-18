import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams, z } from "@/server/core/validation";
import { getThread } from "@/server/collaboration/discussion.service";

type Params = { id: string; threadId: string };
const paramsSchema = idParamSchema.extend({ threadId: z.string().min(1).max(64) });

export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id, threadId } = parseParams(params, paramsSchema);
    return ok(await getThread(id, auth!.userId, threadId));
  },
  { auth: true },
);
