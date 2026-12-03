import { timingSafeEqual } from "crypto";

/**
 * Authorizes a scheduled invocation.
 *
 * Vercel Cron sends `Authorization: Bearer ${CRON_SECRET}` automatically when
 * CRON_SECRET is configured. The external scheduler sends the identical header,
 * so route handlers do not need to change their authentication contract.
 *
 * Fail-closed: an absent secret never authorizes a request.
 */
export function isAuthorizedCron(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;

  const header = req.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) return false;

  const provided = Buffer.from(header.slice(7));
  const expected = Buffer.from(secret);
  if (provided.length !== expected.length) return false;

  return timingSafeEqual(provided, expected);
}
