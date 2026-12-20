import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { updateChapterSchema } from "@/server/collaboration/collaboration-content.schemas";
import {
  archiveWorkspaceChapter,
  getWorkspaceChapter,
  updateWorkspaceChapter,
} from "@/server/collaboration/chapter-collaboration.service";

type Params = { id: string; chapterId: string };
const paramsSchema = idParamSchema.extend({ chapterId: z.string().min(1).max(64) });

export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id, chapterId } = parseParams(params, paramsSchema);
    return ok({ chapter: await getWorkspaceChapter(id, auth!.userId, chapterId) });
  },
  { auth: true },
);

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id, chapterId } = parseParams(params, paramsSchema);
    const input = await parseBody(req, updateChapterSchema);
    return ok(await updateWorkspaceChapter(id, auth!.userId, chapterId, input));
  },
  { auth: true, rateLimit: { limit: 120, windowSeconds: 60, name: "collab:chapter-update" } },
);

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id, chapterId } = parseParams(params, paramsSchema);
    return ok(await archiveWorkspaceChapter(id, auth!.userId, chapterId));
  },
  { auth: true },
);
