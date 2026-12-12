import { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseQuery, z } from "@/server/core/validation";
import {
  getSimilarArticles,
  getSimilarBooks,
  getTrendingContent,
} from "@/server/content/recommendation.service";

const querySchema = z.object({
  type: z.enum(["article", "book", "trending"]),
  id: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(24).default(12),
});

export const GET = withApi(async (req: NextRequest) => {
  const { type, id, limit } = parseQuery(req, querySchema);

  if (type === "article" && id) {
    const articles = await getSimilarArticles(id, { limit });
    return ok({ recommendations: articles });
  }

  if (type === "book" && id) {
    const books = await getSimilarBooks(id, { limit });
    return ok({ recommendations: books });
  }

  if (type === "trending") {
    const trending = await getTrendingContent(limit);
    return ok({ trending });
  }

  return ok({ recommendations: [] });
});
