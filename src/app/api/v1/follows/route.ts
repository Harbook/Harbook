import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { listFollowers, listFollowing } from "@/server/social/follow.service";

const querySchema = paginationQuerySchema.extend({
  type: z.enum(["followers", "following"]).default("followers"),
  userId: z.string().min(1).max(64).optional(),
});

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, querySchema);
    const targetUserId = query.userId ?? auth?.userId;
    if (!targetUserId) {
      return paginated([], {
        page: 1,
        pageSize: 20,
        total: 0,
        totalPages: 0,
        hasNext: false,
        hasPrev: false,
      });
    }

    if (query.type === "followers") {
      const result = await listFollowers(targetUserId, query);
      return paginated(result.items, result.meta);
    }

    const result = await listFollowing(targetUserId, query);
    return paginated(result.items, result.meta);
  },
  { auth: false },
);
