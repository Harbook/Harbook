import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseQuery, z } from "@/server/core/validation";
import {
  getRevenueSummary,
  getRevenueTimeSeries,
} from "@/server/analytics/revenue-analytics.service";

const querySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).default(30),
});

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const { days } = parseQuery(req, querySchema);
    const [summary, timeSeries] = await Promise.all([
      getRevenueSummary(auth!.userId, days),
      getRevenueTimeSeries(auth!.userId, days),
    ]);
    return ok({ summary, timeSeries });
  },
  { auth: true },
);
