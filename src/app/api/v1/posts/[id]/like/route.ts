import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseParams, z } from "@/server/core/validation";
import { like, unlike } from "@/server/social/like.service";

type Params = { id: string };
const paramsSchema = z.object({ id: z.string().min(1).max(64) });

/**
 * Idempotent post likes. The shared like service owns the counter and the
 * notification, so repeated requests can never inflate or deflate likeCount.
 */
export const POST = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, paramsSchema);
    const result = await like(auth!.userId, "POST", id);
    return ok({ liked: result.liked, created: result.created });
  },
  { auth: true, rateLimit: { limit: 120, windowSeconds: 60, name: "posts:like" } },
);

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, paramsSchema);
    const result = await unlike(auth!.userId, "POST", id);
    return ok({ liked: result.liked, removed: result.removed });
  },
  { auth: true, rateLimit: { limit: 120, windowSeconds: 60, name: "posts:unlike" } },
);
