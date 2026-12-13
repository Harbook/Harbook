import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created } from "@/server/core/response";
import { parseBody, z } from "@/server/core/validation";
import { startConnectOnboarding } from "@/server/wallet/connect.service";

const schema = z.object({
  country: z.string().trim().length(2).optional(),
  locale: z.string().trim().max(12).optional(),
  /** Optional provider choice; validated against enabled payout gateways. */
  gatewayKey: z.string().trim().min(2).max(40).optional(),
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
