import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { listAdminWorkspaces } from "@/server/collaboration/admin-collaboration.service";

const querySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  targetType: z.enum(["BOOK", "ARTICLE"]).optional(),
  archived: z.coerce.boolean().optional(),
});

export const GET = withApi(
  async (req: NextRequest) => {
    const query = parseQuery(req, querySchema);
    const result = await listAdminWorkspaces(query);
    return paginated(result.items, result.meta);
  },
  { auth: true, permissions: ["admin:content"] },
);
