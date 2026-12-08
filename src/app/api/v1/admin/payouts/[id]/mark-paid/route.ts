import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { badRequest, notFound } from "@/server/core/errors";
import { markPayoutPaid } from "@/server/wallet/payout.service";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("admin:payouts:mark-paid");

type Params = { id: string };

const schema = z.object({
  transferId: z.string().trim().max(120).nullish(),
  note: z.string().trim().max(500).nullish(),
});

/** Manual/offline payout confirmation by a finance admin. */
export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, schema);

    const payout = await prisma.payout.findUnique({
      where: { id },
      select: { id: true, status: true, userId: true, amountCents: true, currencyCode: true },
    });
    if (!payout) throw notFound("Payout not found");
    if (!["APPROVED", "PROCESSING"].includes(payout.status)) {
      throw badRequest(`Cannot mark a payout paid from status ${payout.status}.`);
    }

    const updated = await markPayoutPaid(id, input.transferId ?? null);

    await prisma.auditLog.create({
      data: {
        actorId: auth!.userId,
        action: "payout.mark_paid",
        targetType: "PAYOUT",
        targetId: id,
        metadata: {
          amountCents: payout.amountCents,
          currencyCode: payout.currencyCode,
          transferId: input.transferId ?? null,
          note: input.note ?? null,
        },
      },
    });

    logger.info({ payoutId: id, actor: auth!.userId }, "Payout marked paid manually");
    return ok({ payout: updated });
  },
  {
    auth: true,
    permissions: ["admin:finance"],
    rateLimit: { limit: 20, windowSeconds: 60, name: "admin:payouts:mark-paid" },
  },
);
