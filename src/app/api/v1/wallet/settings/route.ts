import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { getPlatformSettings } from "@/server/payments/settings.service";

/**
 * CHANGE (wallet): seller-facing payout rules.
 *
 * The wallet page used to read `/admin/settings`, which requires
 * `admin:finance`. A regular author got 403, so `payoutMinimumCents` never
 * loaded and the payout dialog was never rendered — sellers could not request
 * a payout at all. This route exposes only the non-secret rules a seller needs.
 */
export const GET = withApi(
  async (_req: NextRequest) => {
    const settings = await getPlatformSettings();
    return ok({
      settings: {
        payoutMinimumCents: settings.payoutMinimumCents,
        payoutsEnabled: settings.payoutsEnabled,
        sellerOnboardingEnabled: settings.sellerOnboardingEnabled,
        refundWindowDays: settings.refundWindowDays,
      },
    });
  },
  { auth: true },
);
