import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, paginated } from "@/server/core/response";
import {
  idParamSchema,
  paginationQuerySchema,
  parseBody,
  parseParams,
  parseQuery,
  z,
} from "@/server/core/validation";
import { chapterSnapshotSchema } from "@/server/collaboration/collaboration-content.schemas";
import {
  createChapterSnapshot,
  listChapterRevisions,
} from "@/server/collaboration/chapter-content.service";

type Params = { id: string; chapterId: string };
const paramsSchema = idParamSchema.extend({ chapterId: z.string().min(1).max(64) });

export const GET = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id, chapterId } = parseParams(params, paramsSchema);
    const query = parseQuery(req, paginationQuerySchema);
    const result = await listChapterRevisions(id, auth!.userId, chapterId, query);
    return paginated(result.items, result.meta);
  },
  { auth: true },
);

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id, chapterId } = parseParams(params, paramsSchema);
    const input = await parseBody(req, chapterSnapshotSchema);
    return created({
      revision: await createChapterSnapshot(id, auth!.userId, chapterId, input.note),
    });
  },
  { auth: true, rateLimit: { limit: 30, windowSeconds: 60, name: "collab:chapter-snapshot" } },
);
