import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok, paginated } from "@/server/core/response";
import { paginationQuerySchema, parseBody, parseQuery, z } from "@/server/core/validation";
import {
  bookmark,
  bookmarkStatus,
  listBookmarks,
  unbookmark,
} from "@/server/social/bookmark.service";

const targetSchema = z.object({
  targetType: z.enum(["ARTICLE", "BOOK", "POST"]),
  targetId: z.string().min(1).max(64),
});

const listSchema = paginationQuerySchema.extend({
  targetType: z.enum(["ARTICLE", "BOOK", "POST"]).optional(),
  check: z.coerce.boolean().optional(),
});

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, listSchema);

    if (query.check) {
      const target = parseQuery(req, targetSchema);
      return ok(await bookmarkStatus(auth!.userId, target.targetType, target.targetId));
    }

    const result = await listBookmarks(auth!.userId, query);
    return paginated(result.items, result.meta);
  },
  { auth: true },
);

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const { targetType, targetId } = await parseBody(req, targetSchema);
    return ok(await bookmark(auth!.userId, targetType, targetId));
  },
  {
    auth: true,
    permissions: ["social:interact"],
    rateLimit: { limit: 120, windowSeconds: 60, name: "bookmarks:create" },
  },
);

export const DELETE = withApi(
  async (req: NextRequest, { auth }) => {
    const { targetType, targetId } = await parseBody(req, targetSchema);
    return ok(await unbookmark(auth!.userId, targetType, targetId));
  },
  {
    auth: true,
    permissions: ["social:interact"],
    rateLimit: { limit: 120, windowSeconds: 60, name: "bookmarks:delete" },
  },
);
