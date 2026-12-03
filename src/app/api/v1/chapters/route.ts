import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, ok, paginated } from "@/server/core/response";
import { parseBody, parseQuery } from "@/server/core/validation";
import {
  createChapterSchema,
  listChaptersQuerySchema,
  reorderChaptersSchema,
} from "@/server/content/content.schema";
import { createChapter, listChapters, reorderChapters } from "@/server/content/chapter.service";

export const GET = withApi(async (req: NextRequest, { auth }) => {
  const query = parseQuery(req, listChaptersQuerySchema);
  const safeQuery = {
    ...query,
    order: (query.order ?? "asc") as "asc" | "desc",
    pageSize: query.pageSize ?? 20,
    page: query.page ?? 1,
  };
  const result = await listChapters(safeQuery, {
    userId: auth?.userId ?? null,
    permissions: auth?.permissions ?? [],
  });
  return paginated(result.items, result.meta);
});

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, createChapterSchema);
    const safeInput = {
      ...input,
      isFreePreview: input.isFreePreview ?? false,
    };
    const chapter = await createChapter(safeInput, {
      userId: auth!.userId,
      permissions: auth!.permissions,
    });
    return created({ chapter });
  },
  {
    auth: true,
    permissions: ["content:create"],
    requireVerifiedEmail: true,
    rateLimit: { limit: 60, windowSeconds: 60, name: "chapters:create" },
  },
);

export const PUT = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, reorderChaptersSchema);
    const chapters = await reorderChapters(input.bookId, input.chapterIds, {
      userId: auth!.userId,
      permissions: auth!.permissions,
    });
    return ok({ chapters });
  },
  {
    auth: true,
    permissions: ["content:edit"],
    rateLimit: { limit: 30, windowSeconds: 60, name: "chapters:reorder" },
  },
);
