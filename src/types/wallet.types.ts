export type LedgerType =
  | "SALE"
  | "FEE"
  | "REFUND"
  | "PAYOUT_HOLD"
  | "PAYOUT_RELEASE"
  | "PAYOUT"
  | "ADJUSTMENT";

export type PayoutStatus =
  | "REQUESTED"
  | "APPROVED"
  | "PROCESSING"
  | "PAID"
  | "REJECTED"
  | "FAILED"
  | "CANCELED";

export interface WalletSummary {
  walletId: string;
  currencyCode: string;
  availableCents: number;
  pendingCents: number;
  lifetimeEarnedCents: number;
  updatedAt: string;
}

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

export interface PayoutSummary {
  id: string;
  walletId: string;
  userId: string;
  amountCents: number;
  currencyCode: string;
  status: PayoutStatus;
  stripeTransferId: string | null;
  failureReason: string | null;
  adminNote: string | null;
  reviewedById: string | null;
  requestedAt: string;
  processedAt: string | null;
}

export interface ConnectStatus {
  connected: boolean;
  accountId: string | null;
  status: "NOT_CONNECTED" | "PENDING" | "ACTIVE" | "RESTRICTED";
  payoutsEnabled: boolean;
  chargesEnabled: boolean;
  defaultCurrencyCode: string;
  disabledReason: string | null;
}