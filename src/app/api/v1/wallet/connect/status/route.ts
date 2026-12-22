import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseQuery, z } from "@/server/core/validation";
import { getConnectStatus, refreshConnectStatus } from "@/server/wallet/connect.service";

/**
 * CHANGE (provider-safety): `local` reads the stored state without calling the
 * provider. The connect page polls every 5s after returning from onboarding,
 * and `refreshConnectStatus` performs an outbound API call each time — so a
 * cheap DB-only mode keeps polling from hammering the provider.
 *
 * Parsed as an explicit enum: `z.coerce.boolean()` turns "false" into true.
 */
const querySchema = z.object({
  local: z
    .enum(["true", "false", "1", "0"])
    .optional()
    .transform((value) => value === "true" || value === "1"),
});

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const { local } = parseQuery(req, querySchema);
    const status = local
      ? await getConnectStatus(auth!.userId)
      : await refreshConnectStatus(auth!.userId);
    return ok({ connect: status });
  },
  {
    auth: true,
    permissions: ["wallet:payout"],
    // CHANGE (provider-safety): generous enough for 5s polling (12/min) plus
    // manual refresh clicks, but bounded so one user cannot exhaust the
    // provider's quota.
    rateLimit: { limit: 60, windowSeconds: 60, name: "wallet:connect:status" },
  },
);
