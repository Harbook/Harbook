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
  /**
   * CHANGE (dynamic-gateways): provider-agnostic aliases of the legacy columns.
   * The columns keep their historical names (they are part of the Prisma schema
   * and renaming them is a destructive migration), but every consumer should
   * read/write through these fields instead.
   */
  providerReference: string | null;
  providerRefundReference: string | null;
  /** Legacy column names — kept for existing callers. */
  stripePaymentIntentId: string | null;
  stripeRefundId: string | null;
  description: string | null;
  orderId: string | null;
  userId: string | null;
  createdAt: string;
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
    providerReference: row.stripePaymentIntentId,
    providerRefundReference: row.stripeRefundId,
    stripePaymentIntentId: row.stripePaymentIntentId,
    stripeRefundId: row.stripeRefundId,
    description: row.description,
    orderId: row.orderId,
    userId: row.userId,
    createdAt: row.createdAt.toISOString(),
  };
}

export const paymentRepository = {
  async list(
    query: PaginationQuery & {
      type?: TransactionType;
      status?: TransactionStatus;
      userId?: string;
    },
  ): Promise<Paginated<TransactionRecord>> {
    const { page, pageSize, skip, take } = getPagination(query);
    const where: Prisma.TransactionWhereInput = {
      ...(query.type ? { type: query.type } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.userId ? { userId: query.userId } : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.transaction.findMany({ where, skip, take, orderBy: { createdAt: "desc" } }),
      prisma.transaction.count({ where }),
    ]);

    return paginatedResult(rows.map(mapTransaction), total, page, pageSize);
  },

  async create(data: {
    type: TransactionType;
    status: TransactionStatus;
    amountCents: number;
    currencyCode: string;
    userId?: string | null;
    orderId?: string | null;
    /** CHANGE (dynamic-gateways): accepts either name. */
    providerReference?: string | null;
    providerRefundReference?: string | null;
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
        // Legacy columns store whatever reference the configured adapter returned.
        stripePaymentIntentId: data.stripePaymentIntentId ?? data.providerReference ?? null,
        stripeRefundId: data.stripeRefundId ?? data.providerRefundReference ?? null,
        description: data.description ?? null,
      },
    });
    return mapTransaction(row);
  },

  /**
   * CHANGE (dynamic-gateways): renamed intent → provider reference. The old
   * name stays as a thin wrapper so existing call sites keep compiling.
   */
  async findByProviderReference(reference: string): Promise<TransactionRecord | null> {
    const row = await prisma.transaction.findFirst({
      where: { stripePaymentIntentId: reference },
    });
    return row ? mapTransaction(row) : null;
  },

  /** @deprecated use findByProviderReference */
  async findByPaymentIntent(paymentIntentId: string): Promise<TransactionRecord | null> {
    return this.findByProviderReference(paymentIntentId);
  },
};
