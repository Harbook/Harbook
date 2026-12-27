import { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody, z } from "@/server/core/validation";
import { getConversationsSync } from "@/server/messaging/conversation.service";

const bodySchema = z.object({
  ids: z.array(z.string().min(1).max(64)).min(1).max(100),
});

/**
 * POST /api/v1/messages/sync
 *
 * CHANGE (db-load): the cheap change-detection probe.
 *
 * Instead of pulling 100 messages + conversation + counts every 5 seconds,
 * the client asks ONE indexed query for the fingerprints of every conversation
 * it cares about, every 30 seconds. Only ids whose fingerprint actually moved
 * trigger a real refetch. Pusher delivers changes instantly in the meantime,
 * so this endpoint is a safety net for missed events — not the primary path.
 *
 * Membership is enforced inside the service's JOIN: ids the caller does not
 * belong to simply never come back.
 */
export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const { ids } = await parseBody(req, bodySchema);
    const sync = await getConversationsSync(auth!.userId, [...new Set(ids)]);
    return ok({ sync });
  },
  {
    auth: true,
    permissions: ["messaging:use"],
    // 30s probe = 2/min per user; 60/min leaves room for focus catch-ups.
    rateLimit: { limit: 60, windowSeconds: 60, name: "messages:sync" },
  },
);