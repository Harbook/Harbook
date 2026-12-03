import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { listFeed, listPostsByAuthor } from "@/server/social/post.service";

const querySchema = paginationQuerySchema.extend({
  authorId: z.string().min(1).max(64).optional(),
  includePrivate: z.coerce.boolean().optional(),
});

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, querySchema);
    if (query.authorId) {
      const result = await listPostsByAuthor(query.authorId, auth?.userId ?? null, query);
      return paginated(result.items, result.meta);
    }
    if (!auth) {
      return paginated([], {
        page: 1,
        pageSize: query.pageSize ?? 20,
        total: 0,
        totalPages: 0,
        hasNext: false,
        hasPrev: false,
      });
    }
    const result = await listFeed(auth.userId, query);
    return paginated(result.items, result.meta);
  },
  { auth: false },
);
