import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseQuery, z } from "@/server/core/validation";
import {
  getEarningsSummary,
  getEarningsTimeSeries,
} from "@/server/analytics/earnings-analytics.service";

const querySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).default(30),
});

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const { days } = parseQuery(req, querySchema);
    const safeDays = days ?? 30;

    const [summary, timeSeries] = await Promise.all([
      getEarningsSummary(auth!.userId, safeDays),
      getEarningsTimeSeries(auth!.userId, safeDays),
    ]);
    return ok({ summary, timeSeries });
  },
  { auth: true, permissions: ["wallet:view"] },
);
