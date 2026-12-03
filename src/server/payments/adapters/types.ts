/**
 * Payment gateway adapter contract.
 * Every supported gateway (Stripe, PayPal, Paymob, Manual, ...) implements
 * this interface. New adapters are added by:
 *   1) Creating server/payments/adapters/<name>.adapter.ts
 *   2) Registering it in server/payments/gateway-registry.ts
 *
 * The admin UI lists adapters from REGISTRY regardless of whether they have
 * credentials configured — admins see "Coming soon" or "Needs credentials".
 */

export interface CheckoutRequest {
  amountCents: number;
  currencyCode: string;
  customerEmail?: string;
  metadata: Record<string, string>;
  successUrl: string;
  cancelUrl: string;
  /** Gateway-specific config (publishable key, account id, etc.) */
  publicConfig: Record<string, unknown>;
}

export interface CheckoutResponse {
  sessionId: string;
  redirectUrl: string;
  /** Provider-specific reference (payment intent, invoice id, ...). */
  providerReference: string;
}

export interface RefundRequest {
  providerReference: string;
  amountCents: number;
  reason?: "requested_by_customer" | "duplicate" | "fraudulent";
}

export interface RefundResponse {
  refundId: string;
  status: "succeeded" | "pending" | "failed";
  amountCents: number;
}

export interface WebhookContext {
  rawBody: string;
  signature: string | null;
  headers: Record<string, string | null>;
}

export interface WebhookResult {
  /** Provider event id (Stripe event.id, PayPal resource.id, ...). */
  eventId: string;
  /** Provider event type (e.g. "checkout.session.completed"). */
  type: string;
  /** Our normalized action, if the event maps to one. */
  action?: {
    kind: "payment_succeeded" | "payment_failed" | "refunded" | "subscription_active" | "unknown";
    orderId?: string;
    amountCents?: number;
    currencyCode?: string;
    refundAmountCents?: number;
  };
}

export interface AdapterCapabilities {
  /** Can accept one-time payments. */
  payments: boolean;
  /** Can pay out to seller accounts (Connect / Payouts). */
  payouts: boolean;
  /** Can handle recurring subscriptions. */
  subscriptions: boolean;
  /** Required credential fields — surfaced in the admin form. */
  credentialFields: Array<{
    key: string;
    label: string;
    secret: boolean;
    required: boolean;
    hint?: string;
  }>;
  /** Public config keys — returned to clients (publishable keys, etc.). */
  publicConfigFields: Array<{
    key: string;
    label: string;
    hint?: string;
  }>;
}

export interface PaymentGatewayAdapter<Credentials = unknown> {
  /** Stable adapter key, e.g. "stripe", "paypal", "manual". */
  key: string;
  /** Human name shown in the admin UI. */
  name: string;
  capabilities: AdapterCapabilities;

  /** Build a checkout URL/session from decrypted credentials. */
  createCheckout(credentials: Credentials, request: CheckoutRequest): Promise<CheckoutResponse>;

  /** Refund a previous payment. */
  refund(credentials: Credentials, request: RefundRequest): Promise<RefundResponse>;

  /**
   * Verify + decode an incoming webhook. Implementations MUST verify the
   * signature (when provided) and throw AppError("BAD_REQUEST") on failure.
   */
  handleWebhook(credentials: Credentials, ctx: WebhookContext): Promise<WebhookResult>;

  /** Optional: sanity-check credentials before the admin saves them. */
  validateCredentials?(credentials: Credentials): Promise<void> | void;
}
