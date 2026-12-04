import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { listPayouts } from "@/server/wallet/payout.service";

const querySchema = paginationQuerySchema.extend({
  status: z
    .enum(["REQUESTED", "APPROVED", "PROCESSING", "PAID", "REJECTED", "FAILED", "CANCELED"])
    .optional(),
  userId: z.string().min(1).max(64).optional(),
});

export const GET = withApi(
  async (req: NextRequest) => {
    const query = parseQuery(req, querySchema);
    const result = await listPayouts(query, {
      userId: "", // admin sees all
      permissions: ["admin:finance"],
    });
    return paginated(result.items, result.meta);
  },
  { auth: true, permissions: ["admin:finance"] },
);
