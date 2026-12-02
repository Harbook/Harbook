
import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, paginated } from "@/server/core/response";
import { parseBody, parseQuery } from "@/server/core/validation";
import {
  createArticleSchema,
  listContentQuerySchema,
} from "@/server/content/content.schema";
import { createArticle, listArticles } from "@/server/content/content.service";

export const GET = withApi(async (req: NextRequest, { auth }) => {
  const query = parseQuery(req, listContentQuerySchema);

  const result = await listArticles(
    {
      ...query,
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
      order: query.order ?? "desc",
      sort: query.sort ?? "recent",
    },
    {
      userId: auth?.userId ?? null,
      permissions: auth?.permissions ?? [],
    },
  );

  return paginated(result.items, result.meta);
});

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, createArticleSchema);

    const article = await createArticle(
      {
        ...input,
        access: input.access ?? "FREE",
        priceCents: input.priceCents ?? 0,
      },
      {
        userId: auth!.userId,
        permissions: auth!.permissions,
      },
    );

    return created({ article });
  },
  {
    auth: true,
    permissions: ["content:create"],
    requireVerifiedEmail: true,
    rateLimit: {
      limit: 30,
      windowSeconds: 60,
      name: "articles:create",
    },
  },
);
