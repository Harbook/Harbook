import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { chapterContentSchema } from "@/server/collaboration/collaboration-content.schemas";
import { saveChapterContent } from "@/server/collaboration/chapter-content.service";

type Params = { id: string; chapterId: string };
const paramsSchema = idParamSchema.extend({ chapterId: z.string().min(1).max(64) });

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id, chapterId } = parseParams(params, paramsSchema);
    const input = await parseBody(req, chapterContentSchema, { maxBytes: 4_000_000 });
    return ok(await saveChapterContent(id, auth!.userId, chapterId, input));
  },
  { auth: true, rateLimit: { limit: 240, windowSeconds: 60, name: "collab:chapter-content" } },
);
