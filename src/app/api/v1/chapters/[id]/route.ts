import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { noContent, ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams } from "@/server/core/validation";
import { updateChapterSchema } from "@/server/content/content.schema";
import { deleteChapter, updateChapter } from "@/server/content/chapter.service";
import { getReadableChapter } from "@/server/content/content-access.service";

type Params = { id: string };

/**
 * CHANGE (access-control): public read. The paywall is enforced inside
 * getReadableChapter, not by requiring a session.
 */
export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const result = await getReadableChapter(id, {
      userId: auth?.userId ?? null,
      permissions: auth?.permissions ?? [],
    });
    return ok(result);
  },
  { auth: false },
);

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, updateChapterSchema);
    const chapter = await updateChapter(id, input, {
      userId: auth!.userId,
      permissions: auth!.permissions,
    });
    return ok({ chapter });
  },
  {
    auth: true,
    permissions: ["content:edit"],
    rateLimit: { limit: 120, windowSeconds: 60, name: "chapters:update" },
  },
);

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    await deleteChapter(id, { userId: auth!.userId, permissions: auth!.permissions });
    return noContent();
  },
  { auth: true, permissions: ["content:delete"] },
);
