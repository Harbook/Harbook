import { prisma } from "@/server/database/prisma";
import { createLogger } from "@/server/core/logger";
import { getPlatformSettings } from "@/server/payments/settings.service";
import { decryptCredentials } from "@/server/payments/credentials.crypto";
import { getAdapter } from "@/server/payments/gateway-registry";
import { creditPendingFromOrder } from "@/server/wallet/wallet.service";
import {
  markPayoutFailed,
  markPayoutPaid,
  markPayoutProcessing,
} from "@/server/wallet/payout.service";
import { outboxRepository } from "@/server/jobs/outbox.repository";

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
      // CHANGE (collaboration): queue contributor revenue sharing. Never
      // throws — the release itself must not depend on this succeeding.
      await outboxRepository
        .enqueue(prisma, {
          topic: "collaboration.revenue.distribute",
          payload: { orderId: order.id },
          idempotencyKey: `collab-revenue:${order.id}`,
        })
        .catch((error) =>
          logger.warn({ err: error, orderId: order.id }, "Revenue share enqueue failed"),
        );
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

/**
 * Resolve the gateway that pays a specific seller.
 *
 * CHANGE (wallet): the seller's own connected provider now wins over the
 * platform default. A transfer must target the provider that actually holds
 * the seller's account id — sending an account created at provider A through
 * provider B always fails. The adapter is still never hardcoded.
 */
async function resolvePayoutGateway(preferredKey?: string | null) {
  const settings = await getPlatformSettings();

  const consider = (row: {
    key: string;
    adapter: string;
    isEnabled: boolean;
    supportsPayouts: boolean;
    credentialsEncrypted: string | null;
  }) => {
    if (!row.isEnabled || !row.supportsPayouts || !row.credentialsEncrypted) return null;
    const adapter = getAdapter(row.adapter);
    if (!adapter?.createPayout) return null;
    return {
      key: row.key,
      adapter,
      credentials: decryptCredentials<Record<string, unknown>>(row.credentialsEncrypted),
    };
  };

  const orderedKeys = [preferredKey, settings.defaultGatewayKey].filter((key): key is string =>
    Boolean(key),
  );
  for (const key of orderedKeys) {
    const row = await prisma.paymentGateway.findUnique({ where: { key } });
    if (!row) continue;
    const resolved = consider(row);
    if (resolved) return resolved;
  }

  const candidates = await prisma.paymentGateway.findMany({
    where: { isEnabled: true, supportsPayouts: true, credentialsEncrypted: { not: null } },
    orderBy: { sortOrder: "asc" },
  });
  for (const candidate of candidates) {
    const resolved = consider(candidate);
    if (resolved) return resolved;
  }
  return null;
}

/**
 * Processes approved payouts through the configured gateway.
 *
 * A payout is only marked PAID after a real provider transfer succeeds. When no
 * gateway can automate transfers, the payout is left APPROVED for a finance
 * admin to settle offline and mark paid — funds are never silently debited.
 */
export async function processApprovedPayouts(): Promise<{
  processed: number;
  failed: number;
  skipped: number;
}> {
  const settings = await getPlatformSettings();
  if (!settings.payoutsEnabled) {
    logger.info("Payouts are disabled by the platform; skipping the run");
    return { processed: 0, failed: 0, skipped: 0 };
  }

  const payouts = await prisma.payout.findMany({
    where: { status: "APPROVED" },
    take: 20,
    orderBy: { requestedAt: "asc" },
  });
  if (payouts.length === 0) return { processed: 0, failed: 0, skipped: 0 };

  let processed = 0;
  let failed = 0;
  let skipped = 0;

  for (const payout of payouts) {
    const seller = await prisma.sellerAccount.findUnique({ where: { userId: payout.userId } });
    if (!seller?.stripeAccountId) {
      await markPayoutFailed(payout.id, "Seller has no connected payout account.");
      failed += 1;
      continue;
    }

    // CHANGE (wallet): resolve per payout, using the seller's own provider.
    const gateway = await resolvePayoutGateway(seller.payoutGatewayKey);
    if (!gateway) {
      logger.warn(
        { payoutId: payout.id, sellerGateway: seller.payoutGatewayKey },
        "No payout-capable gateway for this seller; awaiting manual settlement",
      );
      skipped += 1;
      continue;
    }

    await markPayoutProcessing(payout.id);

    try {
      // The payout id is the provider idempotency key: a retry cannot double-pay.
      const transfer = await gateway.adapter.createPayout!(gateway.credentials, {
        amountCents: payout.amountCents,
        currencyCode: payout.currencyCode,
        destinationAccountId: seller.stripeAccountId,
        reference: `payout-${payout.id}`,
        metadata: { payoutId: payout.id, userId: payout.userId, gatewayKey: gateway.key },
      });

      if (transfer.status === "failed") {
        await markPayoutFailed(payout.id, "The provider rejected the transfer.");
        failed += 1;
        continue;
      }

      await markPayoutPaid(payout.id, transfer.transferId);
      processed += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 500) : String(error);
      await markPayoutFailed(payout.id, message);
      logger.warn(
        { err: error, payoutId: payout.id, gateway: gateway.key },
        "Payout transfer failed",
      );
      failed += 1;
    }
  }

  logger.info({ processed, failed, skipped }, "Approved payouts processed");
  return { processed, failed, skipped };
}
