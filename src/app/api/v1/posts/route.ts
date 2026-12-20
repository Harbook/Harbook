import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, paginated } from "@/server/core/response";
import { paginationQuerySchema, parseBody, parseQuery, z } from "@/server/core/validation";
import { createPost, listPostsByAuthor, listPublicPosts } from "@/server/social/post.service";

const schema = z.object({
  body: z.string().trim().max(2000),
  visibility: z.enum(["PUBLIC", "FOLLOWERS", "PRIVATE"]).default("PUBLIC"),
  media: z.array(z.unknown()).max(10).optional(),
  articleId: z.string().min(1).max(64).nullish(),
  bookId: z.string().min(1).max(64).nullish(),
});

/**
 * CHANGE (social-home): query contract for the public timeline.
 * `authorId` switches to a single-author timeline with visibility rules.
 */
const querySchema = paginationQuerySchema.extend({
  sort: z.enum(["recent", "popular"]).default("recent"),
  q: z.string().trim().max(120).optional(),
  authorId: z.string().min(1).max(64).optional(),
});

/**
 * CHANGE (social-home): public, paginated posts feed.
 * Works for guests AND signed-in users (viewerLiked resolved when present).
 * This is the data source for /posts.
 */
export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, querySchema);
    const viewerId = auth?.userId ?? null;

    if (query.authorId) {
      const result = await listPostsByAuthor(query.authorId, viewerId, query);
      return paginated(result.items, result.meta);
    }

    const result = await listPublicPosts(viewerId, query);
    return paginated(result.items, result.meta);
  },
  { auth: false },
);

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, schema);
    const post = await createPost(auth!.userId, {
      body: input.body,
      visibility: input.visibility,
      media: input.media,
      articleId: input.articleId ?? null,
      bookId: input.bookId ?? null,
    });
    return created({ post });
  },
  {
    auth: true,
    requireVerifiedEmail: true,
    rateLimit: { limit: 30, windowSeconds: 60, name: "posts:create" },
  },
);
