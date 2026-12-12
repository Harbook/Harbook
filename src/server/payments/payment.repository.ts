import type { Prisma, TransactionType, TransactionStatus } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import type { Paginated, PaginationQuery } from "@/types/api.types";

export interface TransactionRecord {
  id: string;
  type: TransactionType;
  status: TransactionStatus;
  amountCents: number;
  currencyCode: string;
  stripePaymentIntentId: string | null;
  stripeRefundId: string | null;
  description: string | null;
  createdAt: string;
  userId: string | null;
  orderId: string | null;
}

function mapTransaction(
  row: Prisma.TransactionGetPayload<Record<string, never>>,
): TransactionRecord {
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    amountCents: row.amountCents,
    currencyCode: row.currencyCode,
    stripePaymentIntentId: row.stripePaymentIntentId,
    stripeRefundId: row.stripeRefundId,
    description: row.description,
    createdAt: row.createdAt.toISOString(),
    userId: row.userId,
    orderId: row.orderId,
  };
}

export const paymentRepository = {
  async listTransactions(
    query: PaginationQuery & {
      type?: TransactionType;
      status?: TransactionStatus;
      userId?: string;
      orderId?: string;
    },
  ): Promise<Paginated<TransactionRecord>> {
    const { page, pageSize, skip, take } = getPagination(query);

    const where: Prisma.TransactionWhereInput = {
      ...(query.type ? { type: query.type } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.userId ? { userId: query.userId } : {}),
      ...(query.orderId ? { orderId: query.orderId } : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.transaction.findMany({ where, skip, take, orderBy: { createdAt: "desc" } }),
      prisma.transaction.count({ where }),
    ]);

    return paginatedResult(rows.map(mapTransaction), total, page, pageSize);
  },

  async createTransaction(data: {
    type: TransactionType;
    status: TransactionStatus;
    amountCents: number;
    currencyCode: string;
    userId?: string | null;
    orderId?: string | null;
    stripePaymentIntentId?: string | null;
    stripeRefundId?: string | null;
    description?: string | null;
  }): Promise<TransactionRecord> {
    const row = await prisma.transaction.create({
      data: {
        type: data.type,
        status: data.status,
        amountCents: data.amountCents,
        currencyCode: data.currencyCode,
        userId: data.userId ?? null,
        orderId: data.orderId ?? null,
        stripePaymentIntentId: data.stripePaymentIntentId ?? null,
        stripeRefundId: data.stripeRefundId ?? null,
        description: data.description ?? null,
      },
    });
    return mapTransaction(row);
  },

  async findByPaymentIntent(paymentIntentId: string): Promise<TransactionRecord | null> {
    const row = await prisma.transaction.findFirst({
      where: { stripePaymentIntentId: paymentIntentId },
    });
    return row ? mapTransaction(row) : null;
  },
};
