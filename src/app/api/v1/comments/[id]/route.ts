import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { deleteComment, updateComment } from "@/server/social/comment.service";

type Params = { id: string };

const updateSchema = z.object({
  body: z.string().trim().min(1).max(2000),
});

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const { body } = await parseBody(req, updateSchema);
    const comment = await updateComment(
      id,
      { userId: auth!.userId, permissions: auth!.permissions },
      body,
    );
    return ok({ comment });
  },
  {
    auth: true,
    permissions: ["social:interact"],
    rateLimit: { limit: 60, windowSeconds: 60, name: "comments:update" },
  },
);

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    await deleteComment(id, { userId: auth!.userId, permissions: auth!.permissions });
    return ok({ deleted: true });
  },
  {
    auth: true,
    permissions: ["social:interact"],
    rateLimit: { limit: 30, windowSeconds: 60, name: "comments:delete" },
  },
);
