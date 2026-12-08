import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams } from "@/server/core/validation";
import { autosaveSchema } from "@/server/editor/editor.schema";
import { getDraft } from "@/server/editor/editor.service";
import { autosaveDraft } from "@/server/editor/autosave.service";

type Params = { id: string };

/** Lightweight document payload for the editor canvas. */
export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const draft = await getDraft(id, auth!.userId);
    return ok({
      document: {
        id: draft.id,
        type: draft.type,
        title: draft.title,
        content: draft.content,
        contentText: draft.contentText,
        wordCount: draft.wordCount,
        lastSavedAt: draft.lastSavedAt,
        updatedAt: draft.updatedAt,
      },
    });
  },
  { auth: true, permissions: ["content:create"] },
);

/** Autosave channel: sanitized server-side, conflict-aware, snapshot cadence. */
export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, autosaveSchema, { maxBytes: 4_000_000 });
    return ok(await autosaveDraft(id, auth!.userId, input));
  },
  {
    auth: true,
    permissions: ["content:edit"],
    rateLimit: { limit: 300, windowSeconds: 60, name: "editor:autosave" },
  },
);
