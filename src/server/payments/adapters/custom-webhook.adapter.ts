import crypto from "node:crypto";
import { badRequest } from "@/server/core/errors";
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

const logger = createLogger("adapter:custom-webhook");

/**
 * Enhanced custom webhook adapter with arbitrary field mappings.
 *
 * Admins define JSONPath-style expressions for every field they need to extract
 * from webhook payloads, and arbitrary status value lists. This covers ~80% of
 * regional gateways (PayTabs, Tap, Moyasar, Accept, 2Checkout, Authorize.net, ...)
 * without writing a dedicated adapter.
 *
 * Field mappings format (credentials):
 *   {
 *     "orderId": "data.order_id",
 *     "amount": "data.amount.total",
 *     "currency": "data.currency",
 *     "status": "payment.status",
 *     "refundAmount": "refunds.0.amount"  // arbitrary, used by refund events
 *   }
 *
 * Status mappings format (publicConfig.statusMappings):
 *   {
 *     "success": ["paid", "completed", "success", "CAPTURED"],
 *     "failed": ["failed", "declined", "expired"],
 *     "refunded": ["refunded", "REFUND_SUCCESS"]
 *   }
 */

export interface CustomWebhookCredentials {
  webhookSecret?: string;
  signatureHeader?: string;
  signatureAlgorithm?: string;
  /** Arbitrary field mappings: key → JSONPath. */
  fieldMappings?: Record<string, string>;
  /**
   * Optional: how to parse the body before JSONPath resolution.
   * Defaults to "json". "form" parses application/x-www-form-urlencoded.
   */
  bodyFormat?: "json" | "form";
}

export interface CustomWebhookPublicConfig {
  checkoutUrl?: string;
  checkoutUrlOrderIdParam?: string;
  checkoutUrlExtraParams?: Record<string, string>;
  /** Status value lists: success, failed, refunded. */
  statusMappings?: Record<string, string[]>;
  /** Optional template for the event id. */
  eventIdField?: string;
  /** Optional template for the event type. */
  eventTypeField?: string;
}

function getNestedValue(obj: unknown, path: string): unknown {
  if (!path) return undefined;
  const parts = path.split(".");
  let current: unknown = obj;
  for (const part of parts) {
    if (current === null || current === undefined) return undefined;
    if (typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

function verifySignature(
  rawBody: string,
  signature: string,
  secret: string,
  algorithm: string,
): boolean {
  try {
    const normalized = algorithm.toLowerCase().replace("hmac-", "");
    const expected = crypto.createHmac(normalized, secret).update(rawBody).digest("hex");
    const actual = signature.includes("=") ? signature.split("=")[1] : signature;
    if (!actual) return false;
    const a = Buffer.from(expected);
    const b = Buffer.from(actual);
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function parseBody(rawBody: string, format: "json" | "form"): unknown {
  if (format === "form") {
    const params = new URLSearchParams(rawBody);
    const result: Record<string, string> = {};
    for (const [key, value] of params.entries()) result[key] = value;
    return result;
  }
  return JSON.parse(rawBody);
}

function resolveStatusKind(
  status: string | undefined,
  statusMappings: Record<string, string[]> | undefined,
): "payment_succeeded" | "payment_failed" | "refunded" | "unknown" {
  if (!status) return "unknown";
  const normalized = status.trim();
  if (!statusMappings) {
    // Fallback heuristics for common gateways.
    const lower = normalized.toLowerCase();
    if (["paid", "completed", "success", "captured", "approved", "succeeded"].includes(lower))
      return "payment_succeeded";
    if (["failed", "declined", "expired", "rejected", "canceled", "cancelled"].includes(lower))
      return "payment_failed";
    if (["refunded", "refund_success", "refund_completed"].includes(lower)) return "refunded";
    return "unknown";
  }
  if (statusMappings.success?.some((v) => v === normalized)) return "payment_succeeded";
  if (statusMappings.failed?.some((v) => v === normalized)) return "payment_failed";
  if (statusMappings.refunded?.some((v) => v === normalized)) return "refunded";
  return "unknown";
}

function coerceNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function coerceString(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim() !== "") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

export const customWebhookAdapter: PaymentGatewayAdapter<CustomWebhookCredentials> = {
  key: "custom-webhook",
  name: "Custom Webhook Gateway",
  capabilities: {
    payments: true,
    payouts: false,
    subscriptions: false,
    credentialFields: [
      {
        key: "webhookSecret",
        label: "Webhook Secret",
        secret: true,
        required: false,
        hint: "HMAC secret for signature verification",
      },
      {
        key: "signatureHeader",
        label: "Signature Header",
        secret: false,
        required: false,
        hint: "e.g. X-Signature, X-Hub-Signature-256",
      },
      {
        key: "signatureAlgorithm",
        label: "Signature Algorithm",
        secret: false,
        required: false,
        hint: "sha256, sha512, hmac-sha256",
      },
      {
        key: "fieldMappings",
        label: "Field Mappings (JSON)",
        secret: false,
        required: true,
        hint: '{"orderId": "data.order_id", "amount": "data.amount", "currency": "data.currency", "status": "data.status"}',
      },
      {
        key: "bodyFormat",
        label: "Body Format",
        secret: false,
        required: false,
        hint: '"json" (default) or "form"',
      },
    ],
    publicConfigFields: [
      { key: "checkoutUrl", label: "Checkout URL", hint: "Where the buyer is redirected to pay" },
      {
        key: "checkoutUrlOrderIdParam",
        label: "Order ID Param",
        hint: "Query param name for orderId (e.g. order_id)",
      },
      {
        key: "checkoutUrlExtraParams",
        label: "Extra Params (JSON)",
        hint: '{"amount": "{amount}", "currency": "{currency}"}',
      },
      {
        key: "statusMappings",
        label: "Status Mappings (JSON)",
        hint: '{"success": ["paid", "completed"], "failed": ["failed", "declined"], "refunded": ["refunded"]}',
      },
      {
        key: "eventIdField",
        label: "Event ID Field (JSONPath)",
        hint: "Optional: path to a unique event id",
      },
      {
        key: "eventTypeField",
        label: "Event Type Field (JSONPath)",
        hint: "Optional: path to the provider event type",
      },
    ],
  },

  async createCheckout(_credentials, request: CheckoutRequest): Promise<CheckoutResponse> {
    const publicConfig = request.publicConfig as CustomWebhookPublicConfig;
    if (!publicConfig.checkoutUrl) {
      throw badRequest("Checkout URL is not configured for this gateway");
    }

    const url = new URL(publicConfig.checkoutUrl);
    if (publicConfig.checkoutUrlOrderIdParam) {
      url.searchParams.set(publicConfig.checkoutUrlOrderIdParam, request.metadata.orderId ?? "");
    }
    if (publicConfig.checkoutUrlExtraParams) {
      for (const [key, template] of Object.entries(publicConfig.checkoutUrlExtraParams)) {
        const value = template
          .replace("{amount}", String(request.amountCents))
          .replace("{currency}", request.currencyCode)
          .replace("{orderId}", request.metadata.orderId ?? "")
          .replace("{email}", request.customerEmail ?? "");
        url.searchParams.set(key, value);
      }
    }
    url.searchParams.set("success_url", request.successUrl);
    url.searchParams.set("cancel_url", request.cancelUrl);

    logger.info(
      { orderId: request.metadata.orderId, url: url.toString() },
      "Custom webhook checkout redirect",
    );

    return {
      sessionId: `custom-${request.metadata.orderId}-${Date.now()}`,
      redirectUrl: url.toString(),
      providerReference: request.metadata.orderId ?? "",
    };
  },

  async refund(_credentials, request: RefundRequest): Promise<RefundResponse> {
    // Most custom gateways don't expose a refund API — admins mark orders
    // refunded from the admin panel. Ledger entries are created in order.service.
    return {
      refundId: `custom-rf-${Date.now()}`,
      status: "pending",
      amountCents: request.amountCents,
    };
  },

  async handleWebhook(credentials, ctx: WebhookContext): Promise<WebhookResult> {
    if (credentials.webhookSecret && credentials.signatureHeader && ctx.signature) {
      const algorithm = credentials.signatureAlgorithm ?? "sha256";
      if (!verifySignature(ctx.rawBody, ctx.signature, credentials.webhookSecret, algorithm)) {
        logger.warn(
          { signatureHeader: credentials.signatureHeader },
          "Custom webhook signature verification failed",
        );
        throw badRequest("Invalid webhook signature");
      }
    }

    let payload: unknown;
    try {
      payload = parseBody(ctx.rawBody, credentials.bodyFormat ?? "json");
    } catch {
      throw badRequest("Invalid webhook body");
    }

    const mappings = credentials.fieldMappings ?? {};
    const orderId = coerceString(getNestedValue(payload, mappings.orderId ?? ""));
    const amountCents = coerceNumber(getNestedValue(payload, mappings.amount ?? ""));
    const currencyRaw = coerceString(getNestedValue(payload, mappings.currency ?? ""));
    const currencyCode = currencyRaw ? currencyRaw.toUpperCase() : undefined;
    const status = coerceString(getNestedValue(payload, mappings.status ?? ""));
    const refundAmountCents = mappings.refundAmount
      ? coerceNumber(getNestedValue(payload, mappings.refundAmount))
      : amountCents;

    // Read status mappings from publicConfig (passed via a header for webhook routes
    // that don't carry them — alternatively we'll re-fetch from DB in the route).
    const publicConfig = (() => {
      try {
        const raw = ctx.headers["x-public-config"];
        return raw
          ? (JSON.parse(raw) as CustomWebhookPublicConfig)
          : ({} as CustomWebhookPublicConfig);
      } catch {
        return {} as CustomWebhookPublicConfig;
      }
    })();

    const rawEventId = publicConfig.eventIdField
      ? coerceString(getNestedValue(payload, publicConfig.eventIdField))
      : undefined;
    const rawEventType = publicConfig.eventTypeField
      ? coerceString(getNestedValue(payload, publicConfig.eventTypeField))
      : undefined;

    const baseEventId = rawEventId ?? `custom-${orderId ?? "unknown"}-${Date.now()}`;
    const baseType = rawEventType ?? "custom.webhook";

    if (!orderId) {
      return { eventId: baseEventId, type: baseType, action: { kind: "unknown" } };
    }

    const kind = resolveStatusKind(status, publicConfig.statusMappings);
    if (kind === "unknown") {
      logger.info({ orderId, status }, "Custom webhook: unrecognized status");
      return { eventId: baseEventId, type: baseType, action: { kind: "unknown", orderId } };
    }

    if (kind === "refunded") {
      return {
        eventId: baseEventId,
        type: baseType,
        action: {
          kind,
          orderId,
          refundAmountCents: refundAmountCents ?? amountCents,
          currencyCode,
        },
      };
    }

    return {
      eventId: baseEventId,
      type: baseType,
      action: { kind, orderId, amountCents, currencyCode },
    };
  },

  async validateCredentials(credentials: CustomWebhookCredentials): Promise<void> {
    if (!credentials.fieldMappings || typeof credentials.fieldMappings !== "object") {
      throw badRequest("fieldMappings must be a JSON object", { field: "fieldMappings" });
    }
    if (!credentials.fieldMappings.orderId) {
      throw badRequest("fieldMappings must include an 'orderId' path", {
        field: "fieldMappings.orderId",
      });
    }
    if (!credentials.fieldMappings.status) {
      throw badRequest("fieldMappings must include a 'status' path", {
        field: "fieldMappings.status",
      });
    }
    if (
      credentials.bodyFormat &&
      credentials.bodyFormat !== "json" &&
      credentials.bodyFormat !== "form"
    ) {
      throw badRequest("bodyFormat must be 'json' or 'form'", { field: "bodyFormat" });
    }
  },
};
