import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { noContent, ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams } from "@/server/core/validation";
import { updateArticleSchema } from "@/server/content/content.schema";
import { archiveArticle, updateArticle } from "@/server/content/content.service";
import { getReadableArticle } from "@/server/content/content-access.service";

type Params = { id: string };

export const GET = withApi<Params>(async (_req: NextRequest, { auth, params }) => {
  const { id } = parseParams(params, idParamSchema);
  const result = await getReadableArticle(id, {
    userId: auth?.userId ?? null,
    permissions: auth?.permissions ?? [],
  });
  return ok(result);
});

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, updateArticleSchema);
    const article = await updateArticle(id, input, {
      userId: auth!.userId,
      permissions: auth!.permissions,
    });
    return ok({ article });
  },
  {
    auth: true,
    permissions: ["content:edit"],
    rateLimit: { limit: 60, windowSeconds: 60, name: "articles:update" },
  },
);

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    await archiveArticle(id, { userId: auth!.userId, permissions: auth!.permissions });
    return noContent();
  },
  { auth: true, permissions: ["content:delete"] },
);
