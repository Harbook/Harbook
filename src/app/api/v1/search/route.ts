import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { search, type SearchScope } from "@/server/search/search.service";

const querySchema = paginationQuerySchema.extend({
  q: z.string().trim().min(1).max(120),
  scope: z.enum(["all", "articles", "books", "authors", "products"]).optional(),
});

export const GET = withApi(async (req: NextRequest, { auth }) => {
  const query = parseQuery(req, querySchema);
  const results = await search(
    { q: query.q, scope: query.scope, page: query.page, pageSize: query.pageSize },
    auth?.userId ?? null,
  );
  return ok(results);
});
