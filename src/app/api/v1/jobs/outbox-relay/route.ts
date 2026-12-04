import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { env } from "@/config/env";
import { dispatchAll } from "@/server/jobs/job-dispatcher";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("cron:outbox-relay");

export const maxDuration = 60;

/**
 * Third alias for the dispatcher. Having multiple cron paths means Vercel's
 * scheduler wakes us frequently even on the free tier, and the dispatcher
 * itself is cheap when the queue is empty.
 *
 * Verceel cron:
 *   { "path": "/api/v1/jobs/outbox-relay", "schedule": "* * * * *" }
 */
async function handle(req: NextRequest): Promise<NextResponse> {
  const auth = req.headers.get("authorization");
  const secret = req.nextUrl.searchParams.get("secret");
  const authorised = auth === `Bearer ${env.CRON_SECRET}` || secret === env.CRON_SECRET;

  if (!authorised) {
    return NextResponse.json({ success: false, error: { code: "UNAUTHORIZED" } }, { status: 401 });
  }

  try {
    const result = await dispatchAll();
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    logger.error({ err: error }, "Outbox-relay cron crashed");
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
