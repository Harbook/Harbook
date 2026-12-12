import { createLogger } from "@/server/core/logger";
import { isAuthorizedCron } from "@/server/cron/authorize-cron";

/**
 * Daily safety-net sweep.
 *
 * Invokes every background worker once. Each worker must be idempotent and
 * process all work that is already due, so an extra invocation is harmless.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const logger = createLogger("cron:sweep");

const TARGETS = [
  "/api/v1/cron/wallet-release",
  "/api/v1/cron/wallet-payout",
  "/api/v1/jobs/formatting-worker",
  "/api/v1/jobs/notification-dispatch",
  "/api/v1/cron/keep-weasyprint-alive",
] as const;

function baseUrl(req: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  if (configured) return configured;
  const host = req.headers.get("host") ?? "localhost:3000";
  const proto = host.startsWith("localhost") ? "http" : "https";
  return `${proto}://${host}`;
}

async function invoke(origin: string, path: string, secret: string) {
  const started = Date.now();
  try {
    const response = await fetch(`${origin}${path}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(25_000),
      cache: "no-store",
    });

    return {
      path,
      ok: response.ok,
      status: response.status,
      ms: Date.now() - started,
    };
  } catch (error) {
    return {
      path,
      ok: false,
      status: 0,
      ms: Date.now() - started,
      error: error instanceof Error ? error.message : "unknown",
    };
  }
}

async function handle(req: Request): Promise<Response> {
  if (!isAuthorizedCron(req)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const secret = process.env.CRON_SECRET!;
  const origin = baseUrl(req);

  const results = await Promise.all(TARGETS.map((path) => invoke(origin, path, secret)));
  const failed = results.filter((r) => !r.ok);

  logger.info({ total: results.length, failed: failed.length }, "Sweep completed");

  return Response.json(
    { ok: failed.length === 0, total: results.length, failed: failed.length, results },
    { status: failed.length === 0 ? 200 : 207 },
  );
}

export const GET = handle;
export const POST = handle;
