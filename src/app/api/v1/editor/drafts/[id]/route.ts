import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { noContent, ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams } from "@/server/core/validation";
import { updateDraftSchema } from "@/server/editor/editor.schema";
import { deleteDraft, getDraft, updateDraft } from "@/server/editor/editor.service";

type Params = { id: string };

export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    return ok({ draft: await getDraft(id, auth!.userId) });
  },
  { auth: true, permissions: ["content:create"] },
);

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, updateDraftSchema, { maxBytes: 4_000_000 });
    return ok({ draft: await updateDraft(id, auth!.userId, input) });
  },
  {
    auth: true,
    permissions: ["content:edit"],
    rateLimit: { limit: 240, windowSeconds: 60, name: "editor:drafts:update" },
  },
);

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    await deleteDraft(id, auth!.userId);
    return noContent();
  },
  { auth: true, permissions: ["content:delete"] },
);
