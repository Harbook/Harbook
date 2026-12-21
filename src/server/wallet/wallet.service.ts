import { prisma } from "@/server/database/prisma";
import { badRequest, notFound } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import { recordSale, recordFee } from "@/server/wallet/ledger.service";

const logger = createLogger("wallet-service");

export interface WalletSummary {
  walletId: string;
  currencyCode: string;
  availableCents: number;
  pendingCents: number;
  lifetimeEarnedCents: number;
  updatedAt: string;
}

export async function getOrCreateWallet(
  userId: string,
  currencyCode: string,
): Promise<WalletSummary> {
  let wallet = await prisma.walletAccount.findUnique({
    where: { userId_currencyCode: { userId, currencyCode } },
  });

  if (!wallet) {
    wallet = await prisma.walletAccount.create({
      data: { userId, currencyCode, availableCents: 0, pendingCents: 0, lifetimeEarnedCents: 0 },
    });
    logger.info({ userId, currencyCode }, "Wallet created");
  }

  return mapWallet(wallet);
}

export async function getWallet(userId: string, currencyCode: string): Promise<WalletSummary> {
  const wallet = await prisma.walletAccount.findUnique({
    where: { userId_currencyCode: { userId, currencyCode } },
  });
  if (!wallet) throw notFound("Wallet not found");
  return mapWallet(wallet);
}

export async function listWallets(userId: string): Promise<WalletSummary[]> {
  const wallets = await prisma.walletAccount.findMany({
    where: { userId },
    orderBy: { currencyCode: "asc" },
  });
  return wallets.map(mapWallet);
}

/**
 * When an order is paid, credit the seller's wallet as PENDING.
 * The cron job moves pending → available after the refund window closes.
 *
 * NOTE: We use order.sellerNetCents which was snapshotted at checkout time.
 * This ensures the seller's earnings don't change retroactively if the admin
 * updates the platformFeeBps later.
 */
export async function creditPendingFromOrder(orderId: string): Promise<void> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { product: true },
  });
  if (!order) throw notFound("Order not found");
  if (order.status !== "PAID") {
    logger.warn(
      { orderId, status: order.status },
      "Attempted to credit pending for non-paid order",
    );
    return;
  }
  /**
   * CHANGE (money-safety): the sale ledger key is the idempotency guard.
   * A webhook retry or an overlapping cron run must never credit pending twice.
   */
  const alreadyCredited = await prisma.ledgerEntry.findUnique({
    where: { idempotencyKey: `sale-${orderId}` },
    select: { id: true },
  });
  if (alreadyCredited) {
    logger.debug({ orderId }, "Order already credited; skipping");
    return;
  }
  const wallet = await getOrCreateWallet(order.sellerId, order.currencyCode);

  // Credit the net amount (after platform fee) as pending.
  await prisma.$transaction([
    prisma.walletAccount.update({
      where: { id: wallet.walletId },
      data: {
        pendingCents: { increment: order.sellerNetCents },
        lifetimeEarnedCents: { increment: order.sellerNetCents },
      },
    }),
  ]);

  // Ledger entries for audit trail.
  await recordSale(orderId, wallet.walletId, order.amountCents);
  await recordFee(orderId, wallet.walletId, order.platformFeeCents);

  logger.info(
    { orderId, walletId: wallet.walletId, netCents: order.sellerNetCents },
    "Seller wallet credited (pending)",
  );
}

/**
 * Move funds from pending → available. Called by the cron job after the
 * refund window (settings.refundWindowDays) has passed.
 */
export async function releasePendingToAvailable(
  walletId: string,
  amountCents: number,
): Promise<void> {
  if (amountCents <= 0) return;

  const wallet = await prisma.walletAccount.findUnique({ where: { id: walletId } });
  if (!wallet) throw notFound("Wallet not found");
  if (wallet.pendingCents < amountCents) {
    throw badRequest("Insufficient pending balance", {
      pendingCents: wallet.pendingCents,
      requested: amountCents,
    });
  }

  await prisma.walletAccount.update({
    where: { id: walletId },
    data: {
      pendingCents: { decrement: amountCents },
      availableCents: { increment: amountCents },
    },
  });

  logger.info({ walletId, amountCents }, "Pending funds released to available");
}

function mapWallet(row: {
  id: string;
  currencyCode: string;
  availableCents: number;
  pendingCents: number;
  lifetimeEarnedCents: number;
  updatedAt: Date;
}): WalletSummary {
  return {
    walletId: row.id,
    currencyCode: row.currencyCode,
    availableCents: row.availableCents,
    pendingCents: row.pendingCents,
    lifetimeEarnedCents: row.lifetimeEarnedCents,
    updatedAt: row.updatedAt.toISOString(),
  };
}
