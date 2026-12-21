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

/**
 * Autosave channel: sanitized server-side, conflict-aware, snapshot cadence.
 *
 * FIX: Before calling autosaveDraft, we resolve the input ID through getDraft().
 * This handles the case where the client passes a Book/Article ID instead of a
 * Draft ID. getDraft() will:
 * - Return the existing linked draft (if any)
 * - Or create a new draft from the published content and link it back
 *
 * After resolution, we use the actual draft.id for autosave to guarantee the
 * target exists and is owned by the current user.
 */
export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, autosaveSchema, { maxBytes: 4_000_000 });

    // Resolve any Book/Article/Chapter ID into a real Draft ID before autosave.
    // This is the same logic used by GET, so the user experience is consistent.
    const resolved = await getDraft(id, auth!.userId);

    return ok(await autosaveDraft(resolved.id, auth!.userId, input));
  },
  {
    auth: true,
    permissions: ["content:edit"],
    rateLimit: { limit: 300, windowSeconds: 60, name: "editor:autosave" },
  },
);
