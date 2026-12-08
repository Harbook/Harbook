import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams } from "@/server/core/validation";
import { publishDraftSchema } from "@/server/content/content.schema";
import { publishDraft } from "@/server/editor/editor.service";

type Params = { id: string };

const optionsSchema = publishDraftSchema.omit({ draftId: true });

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const options = await parseBody(req, optionsSchema);
    const result = await publishDraft({ ...options, draftId: id }, auth!.userId, auth!.permissions);
    return ok(result);
  },
  {
    auth: true,
    permissions: ["content:publish"],
    requireVerifiedEmail: true,
    rateLimit: { limit: 20, windowSeconds: 60, name: "editor:drafts:publish" },
  },
);
