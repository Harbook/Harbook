import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created } from "@/server/core/response";
import { parseBody, z } from "@/server/core/validation";
import { startConnectOnboarding } from "@/server/wallet/connect.service";

const schema = z.object({
  /** Normalised here so adapters never have to guess the casing. */
  country: z.string().trim().toUpperCase().length(2).optional(),
  locale: z.string().trim().max(12).optional(),
  /**
   * Optional provider choice; validated against enabled payout gateways.
   *
   * CHANGE (key-matching): gateway keys are lowercase by contract
   * (see KEY_PATTERN in gateway.service). `selectPayoutProvider` looks the key
   * up with an exact match, so "Paymob" used to 404 even though "paymob"
   * exists. Normalising here makes the picker forgiving without loosening
   * the stored contract.
   */
  gatewayKey: z.string().trim().toLowerCase().min(2).max(40).optional(),
});

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, schema);
    const onboarding = await startConnectOnboarding(auth!.userId, input);
    return created({ onboarding });
  },
  {
    auth: true,
    permissions: ["wallet:payout"],
    requireVerifiedEmail: true,
    rateLimit: { limit: 5, windowSeconds: 60, name: "wallet:connect:onboard" },
  },
);
