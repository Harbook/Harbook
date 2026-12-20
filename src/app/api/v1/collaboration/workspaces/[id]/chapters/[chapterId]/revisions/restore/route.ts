import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { restoreRevisionSchema } from "@/server/collaboration/collaboration-content.schemas";
import { restoreChapterRevision } from "@/server/collaboration/chapter-content.service";

type Params = { id: string; chapterId: string };
const paramsSchema = idParamSchema.extend({ chapterId: z.string().min(1).max(64) });

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id, chapterId } = parseParams(params, paramsSchema);
    const input = await parseBody(req, restoreRevisionSchema);
    return ok({
      chapter: await restoreChapterRevision(id, auth!.userId, chapterId, input.version),
    });
  },
  { auth: true, rateLimit: { limit: 20, windowSeconds: 60, name: "collab:chapter-restore" } },
);
