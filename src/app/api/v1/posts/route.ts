import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created } from "@/server/core/response";
import { parseBody, z } from "@/server/core/validation";
import { createPost } from "@/server/social/post.service";

const schema = z.object({
  body: z.string().trim().max(2000),
  visibility: z.enum(["PUBLIC", "FOLLOWERS", "PRIVATE"]).default("PUBLIC"),
  media: z.array(z.unknown()).max(10).optional(),
  articleId: z.string().min(1).max(64).nullish(),
  bookId: z.string().min(1).max(64).nullish(),
});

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
