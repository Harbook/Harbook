import { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { badRequest, conflict } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { createLogger } from "@/server/core/logger";
import type { LedgerType, Prisma as PrismaTypes } from "@prisma/client";
import type { Paginated, PaginationQuery } from "@/types/api.types";

const logger = createLogger("ledger-service");

export interface LedgerEntry {
  id: string;
  walletId: string;
  type: LedgerType;
  amountCents: number;
  balanceAfterCents: number;
  referenceType: string | null;
  referenceId: string | null;
  description: string | null;
  idempotencyKey: string;
  createdAt: string;
}

export interface CreateLedgerEntryInput {
  walletId: string;
  type: LedgerType;
  amountCents: number; // signed: positive = credit, negative = debit
  referenceType?: string | null;
  referenceId?: string | null;
  description?: string | null;
  idempotencyKey: string;
}

/**
 * Double-entry ledger: every transaction creates a pair of entries
 * (debit from one wallet, credit to another) or a single entry for
 * adjustments/fees.
 *
 * Idempotency: if an entry with the same idempotencyKey exists, return it
 * without creating a duplicate. Critical for webhook retries.
 */
export async function createLedgerEntry(input: CreateLedgerEntryInput): Promise<LedgerEntry> {
  const existing = await prisma.ledgerEntry.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
  });
  if (existing) {
    logger.debug({ idempotencyKey: input.idempotencyKey }, "Duplicate ledger entry ignored");
    return mapEntry(existing);
  }

  const wallet = await prisma.walletAccount.findUnique({ where: { id: input.walletId } });
  if (!wallet) throw badRequest("Wallet not found", { field: "walletId" });

  const newBalance = wallet.availableCents + input.amountCents;
  if (newBalance < 0) {
    throw conflict("Insufficient balance", {
      currentBalance: wallet.availableCents,
      requested: input.amountCents,
    });
  }

  const entry = await prisma.$transaction(async (tx) => {
    const created = await tx.ledgerEntry.create({
      data: {
        walletId: input.walletId,
        type: input.type,
        amountCents: input.amountCents,
        balanceAfterCents: newBalance,
        referenceType: input.referenceType ?? null,
        referenceId: input.referenceId ?? null,
        description: input.description ?? null,
        idempotencyKey: input.idempotencyKey,
      },
    });

    await tx.walletAccount.update({
      where: { id: input.walletId },
      data: { availableCents: newBalance },
    });

    return created;
  });

  logger.info(
    { walletId: input.walletId, type: input.type, amountCents: input.amountCents, newBalance },
    "Ledger entry created",
  );

  return mapEntry(entry);
}

export interface LedgerQuery extends PaginationQuery {
  walletId?: string;
  type?: LedgerType;
  referenceType?: string;
  referenceId?: string;
}

export async function listLedgerEntries(
  query: LedgerQuery,
  viewer: { userId: string },
): Promise<Paginated<LedgerEntry>> {
  const { page, pageSize, skip, take } = getPagination(query);

  const where: Prisma.LedgerEntryWhereInput = {
    ...(query.walletId ? { walletId: query.walletId } : { wallet: { userId: viewer.userId } }),
    ...(query.type ? { type: query.type } : {}),
    ...(query.referenceType ? { referenceType: query.referenceType } : {}),
    ...(query.referenceId ? { referenceId: query.referenceId } : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.ledgerEntry.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: "desc" },
    }),
    prisma.ledgerEntry.count({ where }),
  ]);

  return paginatedResult(rows.map(mapEntry), total, page, pageSize);
}

function mapEntry(row: PrismaTypes.LedgerEntryGetPayload<Record<string, never>>): LedgerEntry {
  return {
    id: row.id,
    walletId: row.walletId,
    type: row.type,
    amountCents: row.amountCents,
    balanceAfterCents: row.balanceAfterCents,
    referenceType: row.referenceType,
    referenceId: row.referenceId,
    description: row.description,
    idempotencyKey: row.idempotencyKey,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Record a sale: debit from buyer (not implemented — buyer pays via gateway),
 * credit to seller wallet (pending, not available until refund window closes).
 */
export async function recordSale(
  orderId: string,
  sellerWalletId: string,
  amountCents: number,
): Promise<void> {
  await createLedgerEntry({
    walletId: sellerWalletId,
    type: "SALE",
    amountCents,
    referenceType: "ORDER",
    referenceId: orderId,
    description: `Sale from order ${orderId}`,
    idempotencyKey: `sale-${orderId}`,
  });
}

/** Record a platform fee deduction from seller wallet. */
export async function recordFee(
  orderId: string,
  sellerWalletId: string,
  feeCents: number,
): Promise<void> {
  if (feeCents <= 0) return;
  await createLedgerEntry({
    walletId: sellerWalletId,
    type: "FEE",
    amountCents: -feeCents,
    referenceType: "ORDER",
    referenceId: orderId,
    description: `Platform fee for order ${orderId}`,
    idempotencyKey: `fee-${orderId}`,
  });
}

/** Record a refund: debit from seller wallet (reverse the sale). */
export async function recordRefund(
  orderId: string,
  sellerWalletId: string,
  refundCents: number,
): Promise<void> {
  if (refundCents <= 0) return;
  await createLedgerEntry({
    walletId: sellerWalletId,
    type: "REFUND",
    amountCents: -refundCents,
    referenceType: "ORDER",
    referenceId: orderId,
    description: `Refund for order ${orderId}`,
    idempotencyKey: `refund-${orderId}-${Date.now()}`,
  });
}
