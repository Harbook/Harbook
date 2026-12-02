
import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, paginated } from "@/server/core/response";
import { parseBody, parseQuery } from "@/server/core/validation";
import {
  createBookSchema,
  listContentQuerySchema,
} from "@/server/content/content.schema";
import { createBook, listBooks } from "@/server/content/content.service";

export const GET = withApi(async (req: NextRequest, { auth }) => {
  const query = parseQuery(req, listContentQuerySchema);

  const result = await listBooks(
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
    const input = await parseBody(req, createBookSchema);

    const book = await createBook(
      {
        ...input,
        access: input.access ?? "FREE",
        priceCents: input.priceCents ?? 0,
        language: input.language ?? "en",
      },
      {
        userId: auth!.userId,
        permissions: auth!.permissions,
      },
    );

    return created({ book });
  },
  {
    auth: true,
    permissions: ["content:create"],
    requireVerifiedEmail: true,
    rateLimit: {
      limit: 20,
      windowSeconds: 60,
      name: "books:create",
    },
  },
);
