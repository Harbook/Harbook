import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseParams, z } from "@/server/core/validation";
import { follow, isFollowing, unfollow } from "@/server/social/follow.service";

type Params = { userId: string };

const paramsSchema = z.object({ userId: z.string().min(1).max(64) });

export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { userId } = parseParams(params, paramsSchema);
    if (!auth) return ok({ following: false });
    const following = await isFollowing(auth.userId, userId);
    return ok({ following });
  },
  { auth: false },
);

export const POST = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { userId } = parseParams(params, paramsSchema);
    const result = await follow(auth!.userId, userId);
    return ok(result);
  },
  { auth: true, rateLimit: { limit: 60, windowSeconds: 60, name: "follows:create" } },
);

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { userId } = parseParams(params, paramsSchema);
    const result = await unfollow(auth!.userId, userId);
    return ok(result);
  },
  { auth: true, rateLimit: { limit: 60, windowSeconds: 60, name: "follows:delete" } },
);
