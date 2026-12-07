import Stripe from "stripe";
import { prisma } from "@/server/database/prisma";
import { createLogger } from "@/server/core/logger";
import { getPlatformSettings } from "@/server/payments/settings.service";
import { decryptCredentials } from "@/server/payments/credentials.crypto";
import { creditPendingFromOrder } from "@/server/wallet/wallet.service";
import {
  markPayoutFailed,
  markPayoutPaid,
  markPayoutProcessing,
} from "@/server/wallet/payout.service";
import type { StripeCredentials } from "@/server/payments/adapters/stripe.adapter";

const logger = createLogger("cron:wallet");

/**
 * Releases seller earnings after the refund window.
 * Idempotent: a PAYOUT_RELEASE ledger entry keyed by order id prevents double
 * credit even if the cron runs twice or a previous run was interrupted.
 */
export async function releasePendingFunds(): Promise<{ released: number; skipped: number }> {
  const settings = await getPlatformSettings();
  const cutoff = new Date(Date.now() - settings.refundWindowDays * 86_400_000);

  const orders = await prisma.order.findMany({
    where: {
      status: "PAID",
      paidAt: { lt: cutoff },
      refundAmountCents: 0,
    },
    select: { id: true, sellerId: true, currencyCode: true, sellerNetCents: true },
    take: 100,
    orderBy: { paidAt: "asc" },
  });

  let released = 0;
  let skipped = 0;

  for (const order of orders) {
    const releaseKey = `release-${order.id}`;
    const alreadyReleased = await prisma.ledgerEntry.findUnique({
      where: { idempotencyKey: releaseKey },
      select: { id: true },
    });
    if (alreadyReleased) {
      skipped += 1;
      continue;
    }

    const saleKey = `sale-${order.id}`;
    const saleRecorded = await prisma.ledgerEntry.findUnique({
      where: { idempotencyKey: saleKey },
      select: { id: true },
    });
    if (!saleRecorded) {
      await creditPendingFromOrder(order.id);
    }

    const wallet = await prisma.walletAccount.findUnique({
      where: { userId_currencyCode: { userId: order.sellerId, currencyCode: order.currencyCode } },
    });
    if (!wallet) {
      skipped += 1;
      continue;
    }

    const amount = Math.min(order.sellerNetCents, wallet.pendingCents);
    if (amount <= 0) {
      skipped += 1;
      continue;
    }

    try {
      await prisma.$transaction(async (tx) => {
        const current = await tx.walletAccount.findUnique({ where: { id: wallet.id } });
        if (!current) return;

        const balanceAfter = current.availableCents + amount;
        await tx.ledgerEntry.create({
          data: {
            walletId: current.id,
            type: "PAYOUT_RELEASE",
            amountCents: amount,
            balanceAfterCents: balanceAfter,
            referenceType: "ORDER",
            referenceId: order.id,
            description: "Released after the refund window",
            idempotencyKey: releaseKey,
          },
        });

        await tx.walletAccount.update({
          where: { id: current.id },
          data: {
            pendingCents: { decrement: amount },
            availableCents: { increment: amount },
          },
        });
      });
      released += 1;
    } catch (error) {
      logger.warn({ err: error, orderId: order.id }, "Release failed; will retry on next run");
      skipped += 1;
    }
  }

  logger.info(
    { released, skipped, cutoff: cutoff.toISOString() },
    "Pending funds release finished",
  );
  return { released, skipped };
}

async function findPayoutGateway(): Promise<{ credentials: StripeCredentials } | null> {
  const gateway = await prisma.paymentGateway.findFirst({
    where: {
      adapter: "stripe",
      isEnabled: true,
      supportsPayouts: true,
      credentialsEncrypted: { not: null },
    },
    orderBy: { sortOrder: "asc" },
  });
  if (!gateway?.credentialsEncrypted) return null;
  return { credentials: decryptCredentials<StripeCredentials>(gateway.credentialsEncrypted) };
}

/**
 * Processes approved payouts.
 * A payout is only marked PAID after a real provider transfer succeeds.
 * Manual/offline payouts must be marked paid by an admin explicitly.
 */
export async function processApprovedPayouts(): Promise<{ processed: number; failed: number }> {
  const payouts = await prisma.payout.findMany({
    where: { status: "APPROVED" },
    take: 20,
    orderBy: { requestedAt: "asc" },
  });

  let processed = 0;
  let failed = 0;

  for (const payout of payouts) {
    await markPayoutProcessing(payout.id);

    try {
      const seller = await prisma.sellerAccount.findUnique({ where: { userId: payout.userId } });
      if (!seller?.stripeAccountId) {
        await markPayoutFailed(payout.id, "Seller has no connected payout account.");
        failed += 1;
        continue;
      }

      const gateway = await findPayoutGateway();
      if (!gateway) {
        await markPayoutFailed(payout.id, "No payout gateway is configured.");
        failed += 1;
        continue;
      }

      const stripe = new Stripe(gateway.credentials.secretKey);
      const transfer = await stripe.transfers.create({
        amount: payout.amountCents,
        currency: payout.currencyCode.toLowerCase(),
        destination: seller.stripeAccountId,
        metadata: { payoutId: payout.id, userId: payout.userId },
      });

      await markPayoutPaid(payout.id, transfer.id);
      processed += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 500) : String(error);
      await markPayoutFailed(payout.id, message);
      logger.warn({ err: error, payoutId: payout.id }, "Payout transfer failed");
      failed += 1;
    }
  }

  logger.info({ processed, failed }, "Approved payouts processed");
  return { processed, failed };
}
