import { Redis } from "@upstash/redis";

/**
 * CHANGE (presence): Redis-backed online presence.
 *
 * Why not Pusher presence channels? Pusher caps presence channels at 100
 * members, so a single global "who is online" channel would break as soon as
 * the platform passes 100 concurrent users. Upstash Redis is already part of
 * the stack (rate limiting), gives O(1) writes per heartbeat, and scales to
 * any number of users.
 *
 * Model:
 *  - presence:online:{userId}    → "1" with a 70s TTL (heartbeat every 30s,
 *                                  so one missed beat is tolerated)
 *  - presence:last-seen:{userId} → last heartbeat timestamp, no TTL, so
 *                                  offline users still show "last seen …"
 *
 * Redis.fromEnv() reads UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN —
 * the same credentials the rate limiter already uses in production.
 */
const redis = Redis.fromEnv();

const ONLINE_TTL_SECONDS = 70;

const onlineKey = (userId: string) => `presence:online:${userId}`;
const lastSeenKey = (userId: string) => `presence:last-seen:${userId}`;

export interface PresenceEntry {
  online: boolean;
  lastSeenAt: string | null;
}

/** Called by the client heartbeat (~every 30s while the tab is visible). */
export async function recordHeartbeat(userId: string): Promise<void> {
  await redis
    .pipeline()
    .set(onlineKey(userId), "1", { ex: ONLINE_TTL_SECONDS })
    .set(lastSeenKey(userId), Date.now())
    .exec();
}

/** Batch lookup — one round-trip per key family regardless of batch size. */
export async function getPresence(
  userIds: string[],
): Promise<Record<string, PresenceEntry>> {
  if (userIds.length === 0) return {};

  const [online, lastSeen] = await Promise.all([
    redis.mget<(string | null)[]>(...userIds.map(onlineKey)),
    redis.mget<(number | string | null)[]>(...userIds.map(lastSeenKey)),
  ]);

  const result: Record<string, PresenceEntry> = {};
  userIds.forEach((id, i) => {
    const raw = lastSeen[i];
    const ts =
      typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN;
    result[id] = {
      online: online[i] !== null,
      lastSeenAt: Number.isFinite(ts) ? new Date(ts).toISOString() : null,
    };
  });
  return result;
}