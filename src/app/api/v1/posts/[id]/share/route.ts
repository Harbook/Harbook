import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseParams, z } from "@/server/core/validation";
import { recordPostShare } from "@/server/social/post.service";

type Params = { id: string };
const paramsSchema = z.object({ id: z.string().min(1).max(64) });

/**
 * Public share counter. Authentication is optional so visitors can share, and
 * the rate limit falls back to the client IP for anonymous callers.
 */
export const POST = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, paramsSchema);
    const result = await recordPostShare(id, auth?.userId ?? null);
    return ok(result);
  },
  { auth: false, rateLimit: { limit: 60, windowSeconds: 60, name: "posts:share" } },
);
