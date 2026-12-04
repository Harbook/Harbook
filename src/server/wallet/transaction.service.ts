import { prisma } from "@/server/database/prisma";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("wallet:transactions");

export type TransactionType =
  "PURCHASE" | "REFUND" | "SUBSCRIPTION" | "PAYOUT" | "FEE" | "ADJUSTMENT";
export type TransactionStatus = "PENDING" | "SUCCEEDED" | "FAILED";

export interface CreateTransactionInput {
  type: TransactionType;
  status: TransactionStatus;
  amountCents: number;
  currencyCode: string;
  userId?: string | null;
  orderId?: string | null;
  stripePaymentIntentId?: string | null;
  stripeRefundId?: string | null;
  description?: string | null;
}

export async function createTransaction(input: CreateTransactionInput): Promise<string> {
  const row = await prisma.transaction.create({ data: input });
  logger.info(
    { id: row.id, type: input.type, amountCents: input.amountCents },
    "Transaction recorded",
  );
  return row.id;
}

export async function recordPurchase(
  orderId: string,
  amountCents: number,
  currencyCode: string,
  userId: string,
  paymentIntentId: string | null,
): Promise<string> {
  return createTransaction({
    type: "PURCHASE",
    status: "SUCCEEDED",
    amountCents,
    currencyCode,
    userId,
    orderId,
    stripePaymentIntentId: paymentIntentId,
    description: `Purchase for order ${orderId}`,
  });
}

export async function recordPayout(
  payoutId: string,
  amountCents: number,
  currencyCode: string,
  userId: string,
): Promise<string> {
  return createTransaction({
    type: "PAYOUT",
    status: "SUCCEEDED",
    amountCents,
    currencyCode,
    userId,
    description: `Payout ${payoutId}`,
  });
}

export async function recordFee(
  orderId: string,
  feeCents: number,
  currencyCode: string,
): Promise<string> {
  return createTransaction({
    type: "FEE",
    status: "SUCCEEDED",
    amountCents: feeCents,
    currencyCode,
    orderId,
    description: `Platform fee for order ${orderId}`,
  });
}
