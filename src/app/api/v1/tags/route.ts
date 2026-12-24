import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseQuery, z } from "@/server/core/validation";
import { contentRepository } from "@/server/content/content.repository";

const querySchema = z.object({
  q: z.string().trim().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const GET = withApi(async (req: NextRequest) => {
  const { q, limit } = parseQuery(req, querySchema);
  const tags = await contentRepository.searchTags(q, limit ?? 20);
  return ok({ tags });
});
