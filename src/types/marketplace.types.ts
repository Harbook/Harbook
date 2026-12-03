export interface ProductSummary {
  id: string;
  slug: string;
  type: "ARTICLE" | "BOOK";
  targetId: string;
  targetSlug: string;
  title: string;
  description: string | null;
  coverImageUrl: string | null;
  priceCents: number;
  currencyCode: string;
  compareAtPriceCents: number | null;
  status: "DRAFT" | "ACTIVE" | "PAUSED" | "ARCHIVED";
  salesCount: number;
  publishedAt: string | null;
  seller: {
    id: string;
    username: string;
    name: string | null;
    avatarUrl: string | null;
  };
}

export interface OrderSummary {
  id: string;
  number: string;
  status: "PENDING" | "PAID" | "FAILED" | "CANCELED" | "REFUNDED";
  amountCents: number;
  platformFeeCents: number;
  sellerNetCents: number;
  currencyCode: string;
  refundAmountCents: number;
  paidAt: string | null;
  refundedAt: string | null;
  createdAt: string;
  buyer: {
    id: string;
    username: string;
    name: string | null;
    avatarUrl: string | null;
    email: string;
  };
  seller: {
    id: string;
    username: string;
    name: string | null;
    avatarUrl: string | null;
    email: string;
  };
  product: { id: string; title: string; slug: string };
}

export interface CheckoutSession {
  orderId: string;
  orderNumber: string;
  gatewayKey: string;
  redirectUrl: string;
  providerReference: string;
  amountCents: number;
  currencyCode: string;
  platformFeeCents: number;
  sellerNetCents: number;
}

export interface EntitlementSummary {
  id: string;
  targetType: "ARTICLE" | "BOOK";
  targetId: string;
  source: "PURCHASE" | "SUBSCRIPTION" | "FREE" | "ADMIN";
  orderId: string | null;
  subscriptionId: string | null;
  grantedAt: string;
  expiresAt: string | null;
}
