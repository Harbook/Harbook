import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { unauthorized } from "@/server/core/errors";
import { listFollowing } from "@/server/social/follow.service";

const querySchema = paginationQuerySchema.extend({
  userId: z.string().min(1).max(64).optional(),
});

/** Accounts followed by `userId`, or by the signed-in user when omitted. */
export const GET = withApi(async (req: NextRequest, { auth }) => {
  const query = parseQuery(req, querySchema);
  const target = query.userId ?? auth?.userId;
  if (!target) throw unauthorized();
  const result = await listFollowing(target, query);
  return paginated(result.items, result.meta);
});
