import { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { recordHeartbeat } from "@/server/presence/presence.service";

/**
 * POST /api/v1/presence/heartbeat
 *
 * CHANGE (presence): refreshes the caller's online TTL in Redis. Clients beat
 * every 30s while visible → 2 requests/min; the rate limit allows 6/min as
 * headroom for tab-switch bursts while still blocking abuse.
 */
export const POST = withApi(
  async (_req: NextRequest, { auth }) => {
    await recordHeartbeat(auth!.userId);
    return ok({ online: true });
  },
  { auth: true, rateLimit: { limit: 6, windowSeconds: 60, name: "presence:heartbeat" } },
);
