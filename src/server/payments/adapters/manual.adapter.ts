import { customAlphabet } from "nanoid";
import { createLogger } from "@/server/core/logger";
import type {
  CheckoutRequest,
  CheckoutResponse,
  PaymentGatewayAdapter,
  RefundRequest,
  RefundResponse,
  WebhookContext,
  WebhookResult,
} from "./types";

const logger = createLogger("adapter:manual");
const referenceAlphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const makeReference = customAlphabet(referenceAlphabet, 10);

/**
 * Manual / Bank-transfer gateway.
 * No real payment processor involved — the admin marks orders as paid from
 * the admin panel once the wire arrives. Useful for:
 *   - B2B contracts
 *   - Regions without Stripe coverage
 *   - Offline events
 *
 * "Checkout" just generates a reference number and redirects to a
 * payment-instructions page that admins can customize via publicConfig.
 */

export interface ManualCredentials {
  /** Shown to the buyer on the checkout instructions page (bank name, IBAN, etc.). */
  instructions: string;
}

export interface ManualPublicConfig {
  bankName?: string;
  iban?: string;
  swiftCode?: string;
  beneficiaryName?: string;
  notes?: string;
}

export const manualAdapter: PaymentGatewayAdapter<ManualCredentials> = {
  key: "manual",
  name: "Manual / Bank transfer",
  capabilities: {
    payments: true,
    payouts: false,
    subscriptions: false,
    credentialFields: [
      {
        key: "instructions",
        label: "Payment instructions (shown to the buyer)",
        secret: false,
        required: true,
        hint: "Bank details, IBAN, SWIFT — supports plain text",
      },
    ],
    publicConfigFields: [
      { key: "bankName", label: "Bank name" },
      { key: "iban", label: "IBAN" },
      { key: "swiftCode", label: "SWIFT / BIC" },
      { key: "beneficiaryName", label: "Beneficiary name" },
      { key: "notes", label: "Additional notes" },
    ],
  },

  async createCheckout(_credentials, request: CheckoutRequest): Promise<CheckoutResponse> {
    const reference = `MANUAL-${makeReference()}`;
    // The success page reads the reference from the URL and shows the
    // instructions from the gateway's publicConfig (rendered client-side).
    const redirectUrl = new URL(request.successUrl);
    redirectUrl.searchParams.set("reference", reference);
    redirectUrl.searchParams.set("orderId", request.metadata.orderId ?? "");
    redirectUrl.searchParams.set("pending", "1");

    logger.info(
      { reference, orderId: request.metadata.orderId },
      "Manual checkout reference issued",
    );

    return {
      sessionId: reference,
      redirectUrl: redirectUrl.toString(),
      providerReference: reference,
    };
  },

  async refund(_credentials, request: RefundRequest): Promise<RefundResponse> {
    // Manual refunds are recorded by the admin (mark-as-refunded) — this adapter
    // just acknowledges the request. Ledger entries are created in payout.service.
    return {
      refundId: `MANUAL-RF-${makeReference()}`,
      status: "pending",
      amountCents: request.amountCents,
    };
  },

  async handleWebhook(_credentials, _ctx: WebhookContext): Promise<WebhookResult> {
    // No webhooks for manual — all state changes come from admin actions.
    return { eventId: `manual-${Date.now()}`, type: "manual.noop" };
  },
};
