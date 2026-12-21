import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams, parseQuery } from "@/server/core/validation";
import { mentionSearchSchema } from "@/server/collaboration/collaboration-discussion.schemas";
import { getWorkspaceContext, requireCapability } from "@/server/collaboration/collaboration.core";
import { searchMentionables } from "@/server/collaboration/mention.service";

type Params = { id: string };

export const GET = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const { q } = parseQuery(req, mentionSearchSchema);
    const ctx = await getWorkspaceContext(id, auth!.userId);
    requireCapability(ctx, "discussion.participate");
    return ok({
      members: await searchMentionables(id, q),
      allowEveryone:
        ctx.settings.discussions.allowEveryoneMention &&
        ctx.capabilities.has("discussion.moderate"),
    });
  },
  { auth: true },
);
