import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { getBotLogs } from "@/server/bot/bot-analytics.service";

const querySchema = paginationQuerySchema.extend({
  action: z.string().optional(),
  status: z.enum(["PROCESSING", "COMPLETED", "FAILED"]).optional(),
});

export const GET = withApi(
  async (req: NextRequest) => {
    const query = parseQuery(req, querySchema);
    const result = await getBotLogs(query);
    return ok(result);
  },
  { auth: true, permissions: ["admin:settings"] },
);
