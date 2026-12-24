import { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody, z } from "@/server/core/validation";
import { getPresence } from "@/server/presence/presence.service";

const bodySchema = z.object({
  userIds: z.array(z.string().min(1).max(64)).min(1).max(100),
});

/**
 * POST /api/v1/presence
 *
 * CHANGE (presence): batch online/last-seen lookup. POST (not GET) so the id
 * list travels in the body instead of a huge query string. Ids are deduped
 * server-side; the 100-id cap bounds the Redis MGET size.
 *
 * Privacy note: any authenticated user can probe any userId — same exposure
 * as mainstream social apps' activity status. If stricter privacy is needed
 * later, restrict lookups to users sharing a conversation with the caller.
 */
export const POST = withApi(
  async (req: NextRequest) => {
    const { userIds } = await parseBody(req, bodySchema);
    const presence = await getPresence([...new Set(userIds)]);
    return ok({ presence });
  },
  { auth: true, rateLimit: { limit: 30, windowSeconds: 60, name: "presence:query" } },
);
