import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { env } from "@/config/env";
import { processApprovedPayouts } from "@/server/wallet/cron";

export async function POST(req: NextRequest): Promise<NextResponse> {
  const auth = req.headers.get("authorization");
  if (auth !== `Bearer ${env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await processApprovedPayouts();
  return NextResponse.json(result);
}
