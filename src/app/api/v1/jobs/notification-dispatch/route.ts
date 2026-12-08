import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { env } from "@/config/env";
import { dispatchAll } from "@/server/jobs/job-dispatcher";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("cron:notification-dispatch");

export const maxDuration = 60;

/**
 * Separate cron endpoint for email delivery dispatch.
 *
 * Shares the same dispatcher as feed-fanout — the outbox is the single queue,
 * and per-topic handlers route each event to its consumer.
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
    logger.error({ err: error }, "Notification-dispatch cron crashed");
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
