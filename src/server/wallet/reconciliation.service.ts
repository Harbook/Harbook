import { prisma } from "@/server/database/prisma";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("wallet:reconciliation");

export interface ReconciliationResult {
  checked: number;
  discrepancies: Array<{
    walletId: string;
    userId: string;
    expectedAvailable: number;
    actualAvailable: number;
    difference: number;
  }>;
}

/**
 * Reconciles every wallet's available balance against the sum of its ledger
 * entries. Reports discrepancies without auto-correcting — an admin must
 * review and approve adjustments.
 */
export async function reconcileAllWallets(): Promise<ReconciliationResult> {
  const wallets = await prisma.walletAccount.findMany({
    select: { id: true, userId: true, availableCents: true },
  });

  const discrepancies: ReconciliationResult["discrepancies"] = [];
  let checked = 0;

  for (const wallet of wallets) {
    checked += 1;

    const ledgerSum = await prisma.ledgerEntry.aggregate({
      where: { walletId: wallet.id },
      _sum: { amountCents: true },
    });

    const expectedAvailable = ledgerSum._sum.amountCents ?? 0;
    const difference = expectedAvailable - wallet.availableCents;

    if (Math.abs(difference) > 0) {
      discrepancies.push({
        walletId: wallet.id,
        userId: wallet.userId,
        expectedAvailable,
        actualAvailable: wallet.availableCents,
        difference,
      });
      logger.warn(
        {
          walletId: wallet.id,
          userId: wallet.userId,
          expectedAvailable,
          actualAvailable: wallet.availableCents,
          difference,
        },
        "Wallet reconciliation discrepancy found",
      );
    }
  }

  logger.info(
    { checked, discrepancyCount: discrepancies.length },
    "Wallet reconciliation complete",
  );
  return { checked, discrepancies };
}
