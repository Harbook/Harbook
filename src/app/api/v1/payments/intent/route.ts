import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created } from "@/server/core/response";
import { parseBody, z } from "@/server/core/validation";
import { initiateCheckout } from "@/server/payments/checkout.service";

const schema = z.object({
  targetType: z.enum(["ARTICLE", "BOOK"]),
  targetId: z.string().min(1).max(64),
  locale: z.string().max(12).optional(),
});

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, schema);
    const session = await initiateCheckout(auth!.userId, {
      targetType: input.targetType,
      targetId: input.targetId,
      locale: input.locale,
    });
    return created({ session });
  },
  {
    auth: true,
    requireVerifiedEmail: true,
    rateLimit: { limit: 10, windowSeconds: 60, name: "payments:intent" },
  },
);
