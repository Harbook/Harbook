import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseQuery, z } from "@/server/core/validation";
import { getBotAnalytics } from "@/server/bot/bot-analytics.service";

const querySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).default(30),
});

export const GET = withApi(
  async (req: NextRequest) => {
    const { days } = parseQuery(req, querySchema);
    const analytics = await getBotAnalytics(days);
    return ok({ analytics });
  },
  { auth: true, permissions: ["admin:settings"] },
);
