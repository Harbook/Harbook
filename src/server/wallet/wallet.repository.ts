import { prisma } from "@/server/database/prisma";

export interface WalletAccountRow {
  id: string;
  userId: string;
  currencyCode: string;
  availableCents: number;
  pendingCents: number;
  lifetimeEarnedCents: number;
  updatedAt: string;
}

function mapRow(row: {
  id: string;
  userId: string;
  currencyCode: string;
  availableCents: number;
  pendingCents: number;
  lifetimeEarnedCents: number;
  updatedAt: Date;
}): WalletAccountRow {
  return {
    id: row.id,
    userId: row.userId,
    currencyCode: row.currencyCode,
    availableCents: row.availableCents,
    pendingCents: row.pendingCents,
    lifetimeEarnedCents: row.lifetimeEarnedCents,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const walletRepository = {
  async findByUser(userId: string): Promise<WalletAccountRow[]> {
    const rows = await prisma.walletAccount.findMany({
      where: { userId },
      orderBy: { currencyCode: "asc" },
    });
    return rows.map(mapRow);
  },

  async findByUserAndCurrency(
    userId: string,
    currencyCode: string,
  ): Promise<WalletAccountRow | null> {
    const row = await prisma.walletAccount.findUnique({
      where: { userId_currencyCode: { userId, currencyCode } },
    });
    return row ? mapRow(row) : null;
  },

  async getOrCreate(userId: string, currencyCode: string): Promise<WalletAccountRow> {
    const row = await prisma.walletAccount.upsert({
      where: { userId_currencyCode: { userId, currencyCode } },
      update: {},
      create: { userId, currencyCode, availableCents: 0, pendingCents: 0, lifetimeEarnedCents: 0 },
    });
    return mapRow(row);
  },

  async incrementPending(walletId: string, amountCents: number): Promise<void> {
    await prisma.walletAccount.update({
      where: { id: walletId },
      data: {
        pendingCents: { increment: amountCents },
        lifetimeEarnedCents: { increment: amountCents },
      },
    });
  },

  async movePendingToAvailable(walletId: string, amountCents: number): Promise<void> {
    await prisma.walletAccount.update({
      where: { id: walletId },
      data: {
        pendingCents: { decrement: amountCents },
        availableCents: { increment: amountCents },
      },
    });
  },

  async decrementAvailable(walletId: string, amountCents: number): Promise<void> {
    await prisma.walletAccount.update({
      where: { id: walletId },
      data: { availableCents: { decrement: amountCents } },
    });
  },
};
