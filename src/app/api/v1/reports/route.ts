import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, paginated } from "@/server/core/response";
import { paginationQuerySchema, parseBody, parseQuery, z } from "@/server/core/validation";
import { listMyReports, REPORT_REASONS, submitReport } from "@/server/moderation/reports.service";

const createSchema = z.object({
  targetType: z.enum(["ARTICLE", "BOOK", "CHAPTER", "POST", "COMMENT", "USER", "PRODUCT", "DRAFT"]),
  targetId: z.string().min(1).max(64),
  reason: z.enum(REPORT_REASONS),
  details: z.string().trim().max(2000).nullish(),
});

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, paginationQuerySchema);
    const result = await listMyReports(auth!.userId, query);
    return paginated(result.items, result.meta);
  },
  { auth: true },
);

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, createSchema);
    const report = await submitReport(auth!.userId, {
      targetType: input.targetType,
      targetId: input.targetId,
      reason: input.reason,
      details: input.details ?? null,
    });
    return created({ report });
  },
  {
    auth: true,
    requireVerifiedEmail: true,
    rateLimit: { limit: 10, windowSeconds: 300, name: "reports:create" },
  },
);
