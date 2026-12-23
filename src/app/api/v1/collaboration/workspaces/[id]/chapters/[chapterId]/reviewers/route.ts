import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { setReviewersSchema } from "@/server/collaboration/collaboration-content.schemas";
import { setChapterReviewers } from "@/server/collaboration/chapter-collaboration.service";

type Params = { id: string; chapterId: string };
const paramsSchema = idParamSchema.extend({ chapterId: z.string().min(1).max(64) });

export const PUT = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id, chapterId } = parseParams(params, paramsSchema);
    const input = await parseBody(req, setReviewersSchema);
    return ok(await setChapterReviewers(id, auth!.userId, chapterId, input));
  },
  { auth: true, rateLimit: { limit: 60, windowSeconds: 60, name: "collab:chapter-reviewers" } },
);
