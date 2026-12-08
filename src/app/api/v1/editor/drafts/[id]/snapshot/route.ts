import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams } from "@/server/core/validation";
import { snapshotSchema } from "@/server/editor/editor.schema";
import { snapshotDraft } from "@/server/editor/editor.service";

type Params = { id: string };

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const { note } = await parseBody(req, snapshotSchema);
    const version = await snapshotDraft(id, auth!.userId, note);
    return created({ version });
  },
  {
    auth: true,
    permissions: ["content:edit"],
    rateLimit: { limit: 30, windowSeconds: 60, name: "editor:drafts:snapshot" },
  },
);
