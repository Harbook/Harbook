import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, paginated } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, parseQuery } from "@/server/core/validation";
import {
  createChapterSchema,
  listChaptersSchema,
} from "@/server/collaboration/collaboration-content.schemas";
import {
  createWorkspaceChapter,
  listWorkspaceChapters,
} from "@/server/collaboration/chapter-collaboration.service";

type Params = { id: string };

export const GET = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const query = parseQuery(req, listChaptersSchema);
    const result = await listWorkspaceChapters(id, auth!.userId, query);
    return paginated(result.items, result.meta);
  },
  { auth: true },
);

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, createChapterSchema);
    return created({ chapter: await createWorkspaceChapter(id, auth!.userId, input) });
  },
  {
    auth: true,
    requireVerifiedEmail: true,
    rateLimit: { limit: 60, windowSeconds: 60, name: "collab:chapter-create" },
  },
);
