import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { env } from "@/config/env";
import { runFormattingWorker } from "@/server/cron/formatting-worker";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("cron:formatting-endpoint");

export const maxDuration = 60;

async function handle(req: NextRequest): Promise<NextResponse> {
  const header = req.headers.get("authorization");
  const querySecret = req.nextUrl.searchParams.get("secret");
  const authorised = header === `Bearer ${env.CRON_SECRET}` || querySecret === env.CRON_SECRET;

  if (!authorised) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Invalid cron secret." } },
      { status: 401 },
    );
  }

  try {
    const result = await runFormattingWorker();
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    logger.error({ err: error }, "Formatting worker crashed");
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
