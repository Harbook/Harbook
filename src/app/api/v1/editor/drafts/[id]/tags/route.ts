import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams } from "@/server/core/validation";
import { draftTagsSchema } from "@/server/editor/editor.schema";
import { setDraftTags } from "@/server/editor/editor.service";

type Params = { id: string };

export const PUT = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const { tags } = await parseBody(req, draftTagsSchema);
    return ok({ draft: await setDraftTags(id, auth!.userId, tags) });
  },
  {
    auth: true,
    permissions: ["content:edit"],
    rateLimit: { limit: 60, windowSeconds: 60, name: "editor:drafts:tags" },
  },
);
