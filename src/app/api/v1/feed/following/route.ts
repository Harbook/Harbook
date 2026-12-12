import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery } from "@/server/core/validation";
import { listFeed } from "@/server/social/post.service";

/** Personal inbox feed: posts fanout from accounts the viewer follows. */
export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, paginationQuerySchema);
    const result = await listFeed(auth!.userId, query);
    return paginated(result.items, result.meta);
  },
  { auth: true },
);
