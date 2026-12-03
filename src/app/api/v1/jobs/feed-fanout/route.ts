import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { env } from "@/config/env";
import { dispatchAll } from "@/server/jobs/job-dispatcher";
import { createLogger } from "@/server/core/logger";
import { metrics } from "@/server/observability/metrics";

const logger = createLogger("cron:feed-fanout");

export const maxDuration = 60;

/**
 * Vercel cron endpoint: drains the outbox queue.
 *
 * Configured in `vercel.json` as:
 *   { "path": "/api/v1/jobs/feed-fanout", "schedule": "* * * * *" }
 *
 * Secured by `CRON_SECRET` bearer token (Vercel sends it automatically).
 */
async function handle(req: NextRequest): Promise<NextResponse> {
  const auth = req.headers.get("authorization");
  const secret = req.nextUrl.searchParams.get("secret");
  const authorised = auth === `Bearer ${env.CRON_SECRET}` || secret === env.CRON_SECRET;

  if (!authorised) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Invalid cron secret." } },
      { status: 401 },
    );
  }

  try {
    metrics.set(
      "cron_feed_fanout_last_run_ts",
      Date.now(),
      "Last run timestamp for feed-fanout cron",
    );
    const result = await dispatchAll();
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    logger.error({ err: error }, "Feed-fanout cron crashed");
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "INTERNAL",
          message: error instanceof Error ? error.message : "Worker failed.",
        },
      },
      { status: 500 },
    );
  }
}

export const GET = handle;
export const POST = handle;
