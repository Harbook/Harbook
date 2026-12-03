import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, paginated } from "@/server/core/response";
import { paginationQuerySchema, parseBody, parseQuery, z } from "@/server/core/validation";
import { createPost, listFeed, listPostsByAuthor } from "@/server/social/post.service";

const querySchema = paginationQuerySchema.extend({
  authorId: z.string().min(1).max(64).optional(),
  includePrivate: z.coerce.boolean().optional(),
});

const createPostSchema = z.object({
  body: z.string().trim().min(1).max(4000),
  visibility: z.enum(["PUBLIC", "FOLLOWERS", "PRIVATE"]).optional(),
  media: z.array(z.unknown()).optional(),
  articleId: z.string().min(1).max(64).optional().nullable(),
  bookId: z.string().min(1).max(64).optional().nullable(),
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

// FIX: Added POST handler to allow creating new posts from the PostComposer
export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, createPostSchema);
    const post = await createPost(auth!.userId, input);
    return created({ post });
  },
  { 
    auth: true,
    rateLimit: { limit: 30, windowSeconds: 60, name: "feed:create" } 
  },
);