import { prisma } from "@/server/database/prisma";
import { badRequest, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { hasPermission } from "@/config/permissions";
import { getPlatformSettings } from "@/server/payments/settings.service";
import { createLogger } from "@/server/core/logger";
import { createLedgerEntry } from "@/server/wallet/ledger.service";
import type { PayoutStatus, Prisma } from "@prisma/client";
import type { Paginated, PaginationQuery } from "@/types/api.types";

const logger = createLogger("payout-service");

/** Statuses that still reserve part of the available balance. */
const OUTSTANDING: PayoutStatus[] = ["REQUESTED", "APPROVED", "PROCESSING"];

export interface PayoutRecord {
  id: string;
  walletId: string;
  userId: string;
  amountCents: number;
  currencyCode: string;
  status: PayoutStatus;
  /** CHANGE (dynamic-gateways): provider-agnostic alias of the legacy column. */
  providerTransferId: string | null;
  /** Legacy column name — kept for existing clients. */
  stripeTransferId: string | null;
  failureReason: string | null;
  adminNote: string | null;
  reviewedById: string | null;
  requestedAt: string;
  processedAt: string | null;
}

export interface RequestPayoutInput {
  walletId: string;
  amountCents: number;
}

export async function requestPayout(
  input: RequestPayoutInput,
  viewer: { userId: string; permissions: string[] },
): Promise<PayoutRecord> {
  const wallet = await prisma.walletAccount.findUnique({ where: { id: input.walletId } });
  if (!wallet) throw notFound("Wallet not found");
  if (wallet.userId !== viewer.userId && !hasPermission(viewer.permissions, "admin:finance")) {
    throw forbidden();
  }

  const settings = await getPlatformSettings();
  if (!settings.payoutsEnabled) {
    throw badRequest("Payouts are currently disabled by the platform");
  }
  if (input.amountCents < settings.payoutMinimumCents) {
    throw badRequest(`Minimum payout amount is ${settings.payoutMinimumCents} cents`, {
      field: "amountCents",
    });
  }
  if (wallet.availableCents < input.amountCents) {
    throw badRequest("Insufficient available balance", {
      availableCents: wallet.availableCents,
      requested: input.amountCents,
    });
  }

  /**
   * CHANGE (money-safety): outstanding requests already reserve the balance.
   * Without this a seller could open several REQUESTED payouts against the
   * same funds, get them all approved, and drive the wallet negative.
   */
  const reserved = await prisma.payout.aggregate({
    where: { walletId: input.walletId, status: { in: OUTSTANDING } },
    _sum: { amountCents: true },
  });
  const reservedCents = reserved._sum.amountCents ?? 0;
  if (reservedCents + input.amountCents > wallet.availableCents) {
    throw badRequest("Pending payout requests already reserve part of this balance", {
      availableCents: wallet.availableCents,
      reservedCents,
      requested: input.amountCents,
    });
  }

  const payout = await prisma.payout.create({
    data: {
      walletId: input.walletId,
      userId: wallet.userId,
      amountCents: input.amountCents,
      currencyCode: wallet.currencyCode,
      status: "REQUESTED",
    },
  });

  logger.info({ payoutId: payout.id, amountCents: input.amountCents }, "Payout requested");
  return mapPayout(payout);
}

export interface ListPayoutsQuery extends PaginationQuery {
  status?: PayoutStatus;
  userId?: string;
  mine?: boolean;
}

/**
 * CHANGE (privacy): a non-admin ALWAYS sees only their own payouts.
 *
 * The previous filter was `query.mine && !isAdmin`, so omitting `mine`
 * returned every seller's payouts — amounts, admin notes and failure
 * reasons included — to any authenticated caller. Scoping is now derived
 * from the viewer's permission, never from a client-supplied flag.
 */
export async function listPayouts(
  query: ListPayoutsQuery,
  viewer: { userId: string; permissions: string[] },
): Promise<Paginated<PayoutRecord>> {
  const { page, pageSize, skip, take } = getPagination(query);
  const isAdmin = hasPermission(viewer.permissions, "admin:finance");

  const where: Prisma.PayoutWhereInput = {
    ...(isAdmin
      ? query.userId
        ? { userId: query.userId }
        : {}
      : { userId: viewer.userId }),
    ...(query.status ? { status: query.status } : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.payout.findMany({ where, skip, take, orderBy: { requestedAt: "desc" } }),
    prisma.payout.count({ where }),
  ]);

  return paginatedResult(rows.map(mapPayout), total, page, pageSize);
}

/**
 * Admin approves a payout. The actual transfer happens in the cron job
 * (wallet-payout.ts) which calls the gateway adapter.
 */
export async function approvePayout(
  payoutId: string,
  adminNote: string | null,
  reviewer: { id: string },
): Promise<PayoutRecord> {
  const payout = await prisma.payout.findUnique({ where: { id: payoutId } });
  if (!payout) throw notFound("Payout not found");
  if (payout.status !== "REQUESTED") {
    throw badRequest(`Payout cannot be approved in status ${payout.status}`);
  }

  const updated = await prisma.payout.update({
    where: { id: payoutId },
    data: { status: "APPROVED", adminNote, reviewedById: reviewer.id },
  });

  logger.info({ payoutId, reviewer: reviewer.id }, "Payout approved");
  return mapPayout(updated);
}

/**
 * Admin rejects a payout. Funds remain in the seller's available balance.
 */
export async function rejectPayout(
  payoutId: string,
  adminNote: string,
  reviewer: { id: string },
): Promise<PayoutRecord> {
  const payout = await prisma.payout.findUnique({ where: { id: payoutId } });
  if (!payout) throw notFound("Payout not found");
  if (payout.status !== "REQUESTED") {
    throw badRequest(`Payout cannot be rejected in status ${payout.status}`);
  }

  const updated = await prisma.payout.update({
    where: { id: payoutId },
    data: { status: "REJECTED", adminNote, reviewedById: reviewer.id },
  });

  logger.info({ payoutId, reviewer: reviewer.id }, "Payout rejected");
  return mapPayout(updated);
}

/**
 * Mark payout as PROCESSING. Called by the cron job before initiating the
 * gateway transfer.
 */
export async function markPayoutProcessing(payoutId: string): Promise<PayoutRecord> {
  const updated = await prisma.payout.update({
    where: { id: payoutId },
    data: { status: "PROCESSING" },
  });
  return mapPayout(updated);
}

/**
 * Mark payout as PAID after a successful gateway transfer. Debit the wallet
 * and create a ledger entry.
 *
 * CHANGE (money-safety): re-entrant and balance-checked. A repeated call on an
 * already-PAID payout returns the record without debiting twice, and a wallet
 * that no longer holds the funds is rejected instead of going negative.
 * The `transferId` argument is the provider's own reference, stored in the
 * legacy column.
 */
export async function markPayoutPaid(
  payoutId: string,
  transferId: string | null,
): Promise<PayoutRecord> {
  const payout = await prisma.payout.findUnique({ where: { id: payoutId } });
  if (!payout) throw notFound("Payout not found");
  if (payout.status === "PAID") return mapPayout(payout);
  if (payout.status !== "APPROVED" && payout.status !== "PROCESSING") {
    throw badRequest(`Cannot mark a payout paid from status ${payout.status}`);
  }

  const updated = await prisma.$transaction(async (tx) => {
    const wallet = await tx.walletAccount.findUnique({ where: { id: payout.walletId } });
    if (!wallet || wallet.availableCents < payout.amountCents) {
      throw badRequest("Insufficient available balance to settle this payout", {
        availableCents: wallet?.availableCents ?? 0,
        required: payout.amountCents,
      });
    }

    const row = await tx.payout.update({
      where: { id: payoutId },
      data: { status: "PAID", processedAt: new Date(), stripeTransferId: transferId },
    });

    await tx.walletAccount.update({
      where: { id: payout.walletId },
      data: { availableCents: { decrement: payout.amountCents } },
    });

    return row;
  });

  await createLedgerEntry({
    walletId: payout.walletId,
    type: "PAYOUT",
    amountCents: -payout.amountCents,
    referenceType: "PAYOUT",
    referenceId: payout.id,
    description: `Payout ${payout.id}`,
    idempotencyKey: `payout-${payout.id}`,
  });

  logger.info({ payoutId, transferId }, "Payout paid");
  return mapPayout(updated);
}

/**
 * Mark payout as FAILED. Funds remain in the wallet (not debited).
 */
export async function markPayoutFailed(
  payoutId: string,
  failureReason: string,
): Promise<PayoutRecord> {
  const updated = await prisma.payout.update({
    where: { id: payoutId },
    data: { status: "FAILED", processedAt: new Date(), failureReason },
  });
  logger.error({ payoutId, failureReason }, "Payout failed");
  return mapPayout(updated);
}

function mapPayout(row: Prisma.PayoutGetPayload<Record<string, never>>): PayoutRecord {
  return {
    id: row.id,
    walletId: row.walletId,
    userId: row.userId,
    amountCents: row.amountCents,
    currencyCode: row.currencyCode,
    status: row.status,
    providerTransferId: row.stripeTransferId,
    stripeTransferId: row.stripeTransferId,
    failureReason: row.failureReason,
    adminNote: row.adminNote,
    reviewedById: row.reviewedById,
    requestedAt: row.requestedAt.toISOString(),
    processedAt: row.processedAt?.toISOString() ?? null,
  };
}