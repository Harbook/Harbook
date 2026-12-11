import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody, parseQuery, z } from "@/server/core/validation";
import { like, likeStatus, unlike } from "@/server/social/like.service";

const targetSchema = z.object({
  targetType: z.enum(["ARTICLE", "BOOK", "POST", "COMMENT"]),
  targetId: z.string().min(1).max(64),
});

export const GET = withApi(async (req: NextRequest, { auth }) => {
  const { targetType, targetId } = parseQuery(req, targetSchema);
  return ok(await likeStatus(auth?.userId ?? null, targetType, targetId));
});

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const { targetType, targetId } = await parseBody(req, targetSchema);
    return ok(await like(auth!.userId, targetType, targetId));
  },
  {
    auth: true,
    permissions: ["social:interact"],
    rateLimit: { limit: 120, windowSeconds: 60, name: "likes:create" },
  },
);

export const DELETE = withApi(
  async (req: NextRequest, { auth }) => {
    const { targetType, targetId } = await parseBody(req, targetSchema);
    return ok(await unlike(auth!.userId, targetType, targetId));
  },
  {
    auth: true,
    permissions: ["social:interact"],
    rateLimit: { limit: 120, windowSeconds: 60, name: "likes:delete" },
  },
);
