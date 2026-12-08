import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { processSubscriptionRenewals } from "@/server/subscriptions/renewal.service";
import { releasePendingFunds, processApprovedPayouts } from "@/server/wallet/cron";
import { reconcileAllWallets } from "@/server/wallet/reconciliation.service";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("cron-route");

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Scheduled maintenance endpoint.
 *
 * Deliberately NOT wrapped in withApi: there is no session, no browser origin
 * and no JSON body. Authentication is a bearer secret instead, which Vercel
 * Cron sends automatically when CRON_SECRET is configured on the project.
 *
 *   GET /api/v1/cron                 -> every task
 *   GET /api/v1/cron?task=payouts    -> a single task
 *
 * Each task is isolated: one failure never prevents the others from running,
 * and every result is reported so the run can be audited from the response.
 */
const TASKS = {
  subscriptions: processSubscriptionRenewals,
  releases: releasePendingFunds,
  payouts: processApprovedPayouts,
  reconciliation: reconcileAllWallets,
} as const;

type TaskName = keyof typeof TASKS;

function isAuthorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  // Fail closed: an unset secret must never expose financial maintenance.
  if (!secret) return false;

  const header = req.headers.get("authorization") ?? "";
  const provided = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!provided) return false;

  const expected = Buffer.from(secret);
  const actual = Buffer.from(provided);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

async function run(req: NextRequest) {
  if (!process.env.CRON_SECRET) {
    logger.error("CRON_SECRET is not configured; scheduled tasks are disabled");
    return NextResponse.json(
      { ok: false, error: "CRON_SECRET is not configured" },
      { status: 503 },
    );
  }

  if (!isAuthorized(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const requested = req.nextUrl.searchParams.get("task");
  const names: TaskName[] =
    requested && requested !== "all" && requested in TASKS
      ? [requested as TaskName]
      : (Object.keys(TASKS) as TaskName[]);

  const results: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  const startedAt = Date.now();

  for (const name of names) {
    const taskStarted = Date.now();
    try {
      results[name] = await TASKS[name]();
      logger.info({ task: name, ms: Date.now() - taskStarted }, "Cron task finished");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors[name] = message.slice(0, 500);
      logger.error({ err: error, task: name }, "Cron task failed");
    }
  }

  const failed = Object.keys(errors).length;
  const body = {
    ok: failed === 0,
    durationMs: Date.now() - startedAt,
    results,
    ...(failed > 0 ? { errors } : {}),
  };

  // Only a total failure returns 5xx so the scheduler surfaces a red run;
  // partial failures stay visible in the payload and in the logs.
  return NextResponse.json(body, { status: failed === names.length ? 500 : 200 });
}

export async function GET(req: NextRequest) {
  return run(req);
}

export async function POST(req: NextRequest) {
  return run(req);
}
