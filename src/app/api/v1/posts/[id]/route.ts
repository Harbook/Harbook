import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams, z } from "@/server/core/validation";
import { deletePost } from "@/server/social/post.service";

type Params = { id: string };
const paramsSchema = z.object({ id: z.string().min(1).max(64) });

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, paramsSchema);
    await deletePost(id, { userId: auth!.userId, permissions: auth!.permissions });
    return ok({ deleted: true });
  },
  { auth: true, rateLimit: { limit: 30, windowSeconds: 60, name: "posts:delete" } },
);