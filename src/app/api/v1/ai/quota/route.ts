import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok, paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { getQuota } from "@/server/ai/quota.service";
import { aiRepository } from "@/server/ai/ai.repository";

const querySchema = paginationQuerySchema.extend({
  history: z.coerce.boolean().optional(),
});

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, querySchema);

    if (query.history) {
      const result = await aiRepository.listUsage(auth!.userId, query);
      return paginated(result.items, result.meta);
    }

    return ok({ quota: await getQuota(auth!.userId) });
  },
  { auth: true, permissions: ["ai:use"] },
);
