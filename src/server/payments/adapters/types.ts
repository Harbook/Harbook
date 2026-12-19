/**
 * Payment gateway adapter contract.
 *
 * Two distinct layers:
 *   - Adapters (this folder + gateway-registry) are *integration strategies*:
 *     universal REST, custom webhook, and manual. They contain no keys and
 *     are never selected by name in business logic.
 *   - Providers (any PSP, wallet or bank) are PaymentGateway rows an admin
 *     creates from the dashboard, pointing at one of these strategies and
 *     carrying encrypted credentials plus payload mappings.
 *
 * Every capability beyond checkout/refund/webhook is optional: a gateway that
 * cannot do it simply omits the method and the platform degrades gracefully.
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
  /**
   * "payment" charges once; "subscription" asks the provider to bill on a
   * recurring schedule. Adapters without native recurring support fall back to
   * a single charge and the platform renewal job handles the period end.
   */
  mode?: "payment" | "subscription";
  /** Required when mode is "subscription". */
  interval?: "MONTH" | "YEAR";
  /** Free trial length in days; only used when mode is "subscription". */
  trialPeriodDays?: number;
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

/** Result of asking the provider whether a reference settled. */
export interface PaymentStatusResult {
  paid: boolean;
  /** Canonical provider reference to store, when it differs from the input. */
  reference?: string;
  amountCents?: number;
  currencyCode?: string;
}

/** Move funds to a seller's provider account. */
export interface PayoutRequest {
  amountCents: number;
  currencyCode: string;
  destinationAccountId: string;
  metadata: Record<string, string>;
  /** Stable idempotency key so a retried cron run cannot pay twice. */
  reference: string;
}

export interface PayoutResponse {
  transferId: string;
  status: "succeeded" | "pending" | "failed";
}

export type PayoutAccountState = "NOT_CONNECTED" | "PENDING" | "ACTIVE" | "RESTRICTED";

export interface PayoutAccountStatus {
  accountId: string;
  status: PayoutAccountState;
  payoutsEnabled: boolean;
  chargesEnabled: boolean;
  disabledReason: string | null;
}

export interface OnboardingRequest {
  userId: string;
  email?: string;
  country?: string;
  returnUrl: string;
  refreshUrl: string;
  existingAccountId?: string | null;
}

export interface OnboardingResponse {
  accountId: string;
  url: string;
}

export interface WebhookContext {
  rawBody: string;
  signature: string | null;
  headers: Record<string, string | null>;
  /**
   * Set only for server-side replays initiated by a finance admin. Adapters
   * skip signature verification because the payload was already verified when
   * it was first received and stored.
   */
  trusted?: boolean;
}

export interface WebhookResult {
  /** Provider event id (the provider's own unique id for this delivery). */
  eventId: string;
  /** Provider event type (e.g. "checkout.session.completed"). */
  type: string;
  /** Our normalized action, if the event maps to one. */
  action?: {
    kind:
      | "payment_succeeded"
      | "payment_failed"
      | "refunded"
      | "subscription_active"
      | "subscription_canceled"
      | "unknown";
    /** One-time purchase order. */
    orderId?: string;
    /** Our internal Subscription id, when the provider echoes our metadata. */
    subscriptionId?: string;
    /** Provider subscription id, used to resolve renewals. */
    providerSubscriptionId?: string;
    /** Payment intent / invoice id — the idempotency key for activation. */
    providerReference?: string;
    /** End of the paid period, when the provider reports it. */
    periodEnd?: string;
    cancelAtPeriodEnd?: boolean;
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
  /**
   * CHANGE (dynamic-gateways): optional event suggestions for the admin UI.
   * A vendor-specific adapter can declare the event types it understands so
   * the wizard can offer them as chips. Generic strategies (rest-api,
   * custom-webhook, manual) leave this undefined — the events depend on the
   * provider the admin configures, so they type them by hand. A gateway's own
   * persisted `webhookEvents` list always overrides these suggestions.
   */
  webhookEvents?: string[];
}

export interface PaymentGatewayAdapter<Credentials = unknown> {
  /** Stable adapter key, e.g. "rest-api", "custom-webhook", "manual". */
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
   * signature (when provided) and throw AppError("BAD_REQUEST") on failure,
   * unless ctx.trusted marks an admin-initiated replay.
   */
  handleWebhook(credentials: Credentials, ctx: WebhookContext): Promise<WebhookResult>;
  /** Optional: sanity-check credentials before the admin saves them. */
  validateCredentials?(credentials: Credentials): Promise<void> | void;

  /**
   * Optional: ask the provider whether a reference is paid. Used by the
   * buyer-facing confirmation when a webhook has not arrived yet. Gateways
   * without a status API omit this and the webhook stays the source of truth.
   */
  getPaymentStatus?(credentials: Credentials, reference: string): Promise<PaymentStatusResult>;

  /**
   * Optional seller payout. When absent, approved payouts stay pending until a
   * finance admin settles them offline and marks them paid.
   */
  createPayout?(credentials: Credentials, request: PayoutRequest): Promise<PayoutResponse>;
  /** Optional: create (or reuse) a seller account and return an onboarding URL. */
  createPayoutAccount?(
    credentials: Credentials,
    request: OnboardingRequest,
  ): Promise<OnboardingResponse>;
  /** Optional: read the live KYC/capability state of a seller account. */
  getPayoutAccount?(credentials: Credentials, accountId: string): Promise<PayoutAccountStatus>;
}
