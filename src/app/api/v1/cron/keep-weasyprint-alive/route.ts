import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { env } from "@/config/env";

export async function POST(req: NextRequest): Promise<NextResponse> {
  if (req.headers.get("authorization") !== `Bearer ${env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!env.WEASYPRINT_BASE_URL) return NextResponse.json({ skipped: true });

  try {
    const res = await fetch(`${env.WEASYPRINT_BASE_URL}/health`, {
      signal: AbortSignal.timeout(10_000),
    });
    return NextResponse.json({ ok: res.ok });
  } catch (error) {
    return NextResponse.json({
      ok: false,
      error: error instanceof Error ? error.message : "failed",
    });
  }
}

export const GET = POST;
