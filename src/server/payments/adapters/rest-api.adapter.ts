import crypto from "node:crypto";
import { badRequest, serviceUnavailable } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import type {
  CheckoutRequest,
  CheckoutResponse,
  OnboardingRequest,
  OnboardingResponse,
  PaymentGatewayAdapter,
  PaymentStatusResult,
  PayoutAccountStatus,
  PayoutRequest,
  PayoutResponse,
  RefundRequest,
  RefundResponse,
  WebhookContext,
  WebhookResult,
} from "./types";

const logger = createLogger("adapter:rest-api");

/**
 * Universal REST gateway adapter — the gateway-agnostic path.
 *
 * Checkout, payment status, refunds, seller payouts and seller onboarding are
 * all configured from Admin -> Payment gateways. Any provider that exposes an
 * HTTP API can be integrated without writing or registering a new adapter.
 * Every outbound URL is admin-controlled and therefore restricted to public
 * HTTPS hosts.
 */
export interface RestApiCredentials {
  baseUrl?: string;
  checkoutPath?: string;
  httpMethod?: "POST" | "GET" | "PUT";
  authType?: "none" | "bearer" | "basic" | "header" | "query";
  authToken?: string;
  authUsername?: string;
  authPassword?: string;
  authHeaderName?: string;
  authQueryParam?: string;
  headers?: Record<string, string>;
  bodyTemplate?: string;
  redirectUrlPath?: string;
  referencePath?: string;
  redirectUrlTemplate?: string;
  /** Payment status lookup. */
  statusPath?: string;
  statusValuePath?: string;
  statusReferencePath?: string;
  /** Refunds. */
  refundPath?: string;
  refundBodyTemplate?: string;
  refundIdPath?: string;
  /** Seller payouts. */
  payoutPath?: string;
  payoutBodyTemplate?: string;
  payoutIdPath?: string;
  payoutStatusPath?: string;
  /** Seller onboarding. */
  accountPath?: string;
  accountBodyTemplate?: string;
  accountIdPath?: string;
  accountLinkPath?: string;
  accountLinkTemplate?: string;
  accountStatusPath?: string;
  accountPayoutsEnabledPath?: string;
  accountChargesEnabledPath?: string;
  accountDisabledReasonPath?: string;
  /** Webhook verification + mapping. */
  webhookSecret?: string;
  signatureHeader?: string;
  signatureAlgorithm?: string;
  fieldMappings?: Record<string, string>;
  bodyFormat?: "json" | "form";
}

export interface RestApiPublicConfig {
  checkoutUrl?: string;
  checkoutUrlOrderIdParam?: string;
  checkoutUrlExtraParams?: Record<string, string>;
  statusMappings?: Record<string, string[]>;
  eventIdField?: string;
  eventTypeField?: string;
  successUrlParam?: string;
  cancelUrlParam?: string;
  /** Status values meaning "settled" for the status endpoint. */
  statusPaidStates?: string[];
  payoutSuccessStates?: string[];
  payoutPendingStates?: string[];
}

function getPath(source: unknown, path?: string): unknown {
  if (!path) return undefined;
  let current: unknown = source;
  for (const part of path.split(".")) {
    if (current === null || current === undefined) return undefined;
    if (Array.isArray(current)) {
      const index = Number(part);
      if (!Number.isInteger(index)) return undefined;
      current = current[index];
      continue;
    }
    if (typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

function asString(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim() !== "") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function asBoolean(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1;
  if (typeof value === "string") {
    return ["true", "1", "yes", "enabled", "active"].includes(value.toLowerCase());
  }
  return false;
}

/**
 * Outbound calls are admin-configured, so the target must be a public HTTPS
 * host. This blocks credential leaks to internal services and plain HTTP.
 */
function assertPublicHttps(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw badRequest("Gateway URL is not a valid absolute URL");
  }
  if (parsed.protocol !== "https:") throw badRequest("Gateway URL must use https");
  const host = parsed.hostname.toLowerCase();
  const blocked =
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host === "::1";
  if (blocked) throw badRequest("Gateway URL must point to a public host");
}

function buildVariables(request: CheckoutRequest): Record<string, string> {
  const vars: Record<string, string> = {
    amount: String(request.amountCents),
    amountDecimal: (request.amountCents / 100).toFixed(2),
    currency: request.currencyCode,
    currencyLower: request.currencyCode.toLowerCase(),
    email: request.customerEmail ?? "",
    successUrl: request.successUrl,
    cancelUrl: request.cancelUrl,
    interval: request.interval ?? "",
    mode: request.mode ?? "payment",
    timestamp: String(Math.floor(Date.now() / 1000)),
    reference: `ref-${Date.now()}`,
  };
  for (const [key, value] of Object.entries(request.metadata)) {
    vars[key] = value;
    vars[`meta.${key}`] = value;
  }
  return vars;
}

function render(template: string, vars: Record<string, string>): string {
  return template.replace(/\{([a-zA-Z0-9_.]+)\}/g, (match, key: string) =>
    key in vars ? vars[key]! : match,
  );
}

function renderJson(template: string, vars: Record<string, string>): unknown {
  const rendered = render(template, vars);
  try {
    return JSON.parse(rendered);
  } catch {
    throw badRequest("Gateway body template is not valid JSON after substitution");
  }
}

function authHeaders(
  credentials: RestApiCredentials,
  vars: Record<string, string>,
  endpoint?: URL,
): Record<string, string> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  for (const [key, template] of Object.entries(credentials.headers ?? {})) {
    headers[key.toLowerCase()] = render(template, vars);
  }
  const authType = credentials.authType ?? "none";
  if (authType === "bearer" && credentials.authToken) {
    headers.authorization = `Bearer ${credentials.authToken}`;
  } else if (authType === "basic") {
    const pair = `${credentials.authUsername ?? ""}:${credentials.authPassword ?? ""}`;
    headers.authorization = `Basic ${Buffer.from(pair).toString("base64")}`;
  } else if (authType === "header" && credentials.authHeaderName && credentials.authToken) {
    headers[credentials.authHeaderName.toLowerCase()] = credentials.authToken;
  } else if (
    authType === "query" &&
    credentials.authQueryParam &&
    credentials.authToken &&
    endpoint
  ) {
    endpoint.searchParams.set(credentials.authQueryParam, credentials.authToken);
  }
  return headers;
}

function endpointFor(baseUrl: string, path: string): URL {
  const url = new URL(`${baseUrl.replace(/\/$/, "")}/${path.replace(/^\//, "")}`);
  assertPublicHttps(url.toString());
  return url;
}

async function callProvider(
  url: URL,
  method: string,
  headers: Record<string, string>,
  body?: string,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url.toString(), {
      method,
      headers,
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    logger.error({ err: error }, "Gateway request failed");
    throw serviceUnavailable("Payment gateway did not respond");
  }

  const text = await response.text();
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = Object.fromEntries(new URLSearchParams(text));
  }

  if (!response.ok) {
    const message =
      asString(getPath(payload, "message")) ??
      asString(getPath(payload, "error")) ??
      `HTTP ${response.status}`;
    logger.warn({ status: response.status, message }, "Gateway rejected the request");
    throw badRequest(`Payment gateway error: ${message}`);
  }
  return payload;
}

function readPublicConfig(ctx: WebhookContext): RestApiPublicConfig {
  try {
    const raw = ctx.headers["x-public-config"];
    return raw ? (JSON.parse(raw) as RestApiPublicConfig) : {};
  } catch {
    return {};
  }
}

function verifyHmac(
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

function parsePayload(rawBody: string, format: "json" | "form"): unknown {
  if (format === "form") {
    const params = new URLSearchParams(rawBody);
    const result: Record<string, string> = {};
    for (const [key, value] of params.entries()) result[key] = value;
    return result;
  }
  return JSON.parse(rawBody);
}

type ActionKind =
  | "payment_succeeded"
  | "payment_failed"
  | "refunded"
  | "subscription_active"
  | "subscription_canceled"
  | "unknown";

function resolveKind(status: string | undefined, mappings?: Record<string, string[]>): ActionKind {
  if (!status) return "unknown";
  const value = status.trim();
  if (mappings) {
    if (mappings.success?.includes(value)) return "payment_succeeded";
    if (mappings.failed?.includes(value)) return "payment_failed";
    if (mappings.refunded?.includes(value)) return "refunded";
    if (mappings.subscriptionActive?.includes(value)) return "subscription_active";
    if (mappings.subscriptionCanceled?.includes(value)) return "subscription_canceled";
    return "unknown";
  }
  const lower = value.toLowerCase();
  if (["paid", "completed", "success", "captured", "approved", "succeeded"].includes(lower))
    return "payment_succeeded";
  if (["failed", "declined", "expired", "rejected", "canceled", "cancelled"].includes(lower))
    return "payment_failed";
  if (["refunded", "refund_success", "refund_completed"].includes(lower)) return "refunded";
  if (["active", "trialing", "renewed", "subscription_active"].includes(lower))
    return "subscription_active";
  return "unknown";
}

/** Accepts unix seconds, unix millis or an ISO string. */
function parsePeriodEnd(value: unknown): string | undefined {
  const numeric = asNumber(value);
  if (numeric !== undefined) {
    const millis = numeric > 1e12 ? numeric : numeric * 1000;
    return new Date(millis).toISOString();
  }
  const text = asString(value);
  if (!text) return undefined;
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

const DEFAULT_PAID_STATES = ["paid", "succeeded", "completed", "success", "captured", "approved"];

export const restApiAdapter: PaymentGatewayAdapter<RestApiCredentials> = {
  key: "rest-api",
  name: "Universal REST Gateway",
  capabilities: {
    payments: true,
    payouts: true,
    subscriptions: true,
    credentialFields: [
      {
        key: "baseUrl",
        label: "API base URL",
        secret: false,
        required: false,
        hint: "https://api.provider.com",
      },
      {
        key: "checkoutPath",
        label: "Checkout path",
        secret: false,
        required: false,
        hint: "/v1/checkout/sessions",
      },
      {
        key: "httpMethod",
        label: "HTTP method",
        secret: false,
        required: false,
        hint: "POST (default), GET or PUT",
      },
      {
        key: "authType",
        label: "Auth type",
        secret: false,
        required: false,
        hint: "none | bearer | basic | header | query",
      },
      { key: "authToken", label: "Auth token / API key", secret: true, required: false },
      { key: "authUsername", label: "Basic auth username", secret: false, required: false },
      { key: "authPassword", label: "Basic auth password", secret: true, required: false },
      {
        key: "authHeaderName",
        label: "Custom auth header name",
        secret: false,
        required: false,
        hint: "e.g. X-Api-Key",
      },
      {
        key: "authQueryParam",
        label: "Auth query param",
        secret: false,
        required: false,
        hint: "e.g. api_key",
      },
      {
        key: "headers",
        label: "Extra headers (JSON)",
        secret: false,
        required: false,
        hint: '{"Content-Type": "application/json"}',
      },
      {
        key: "bodyTemplate",
        label: "Checkout body template (JSON)",
        secret: false,
        required: false,
        hint: '{"amount": {amount}, "currency": "{currency}", "order_id": "{orderId}", "email": "{email}"}',
      },
      {
        key: "redirectUrlPath",
        label: "Redirect URL path in response",
        secret: false,
        required: false,
        hint: "data.checkout_url",
      },
      {
        key: "referencePath",
        label: "Reference path in response",
        secret: false,
        required: false,
        hint: "data.payment_key",
      },
      {
        key: "redirectUrlTemplate",
        label: "Redirect URL template",
        secret: false,
        required: false,
        hint: "https://pay.provider.com/{reference}",
      },
      {
        key: "statusPath",
        label: "Payment status path",
        secret: false,
        required: false,
        hint: "/v1/payments/{reference}",
      },
      {
        key: "statusValuePath",
        label: "Status value path",
        secret: false,
        required: false,
        hint: "data.status",
      },
      {
        key: "statusReferencePath",
        label: "Canonical reference path",
        secret: false,
        required: false,
        hint: "data.id",
      },
      {
        key: "refundPath",
        label: "Refund path",
        secret: false,
        required: false,
        hint: "/v1/refunds",
      },
      {
        key: "refundBodyTemplate",
        label: "Refund body template (JSON)",
        secret: false,
        required: false,
        hint: '{"payment_id": "{reference}", "amount": {amount}}',
      },
      {
        key: "refundIdPath",
        label: "Refund id path",
        secret: false,
        required: false,
        hint: "data.id",
      },
      {
        key: "payoutPath",
        label: "Payout path",
        secret: false,
        required: false,
        hint: "/v1/transfers",
      },
      {
        key: "payoutBodyTemplate",
        label: "Payout body template (JSON)",
        secret: false,
        required: false,
        hint: '{"amount": {amount}, "currency": "{currency}", "account": "{destination}", "reference": "{reference}"}',
      },
      {
        key: "payoutIdPath",
        label: "Payout id path",
        secret: false,
        required: false,
        hint: "data.id",
      },
      {
        key: "payoutStatusPath",
        label: "Payout status path",
        secret: false,
        required: false,
        hint: "data.status",
      },
      {
        key: "accountPath",
        label: "Seller account path",
        secret: false,
        required: false,
        hint: "/v1/subaccounts",
      },
      {
        key: "accountBodyTemplate",
        label: "Account body template (JSON)",
        secret: false,
        required: false,
        hint: '{"email": "{email}", "country": "{country}", "return_url": "{returnUrl}"}',
      },
      {
        key: "accountIdPath",
        label: "Account id path",
        secret: false,
        required: false,
        hint: "data.id",
      },
      {
        key: "accountLinkPath",
        label: "Onboarding URL path",
        secret: false,
        required: false,
        hint: "data.onboarding_url",
      },
      {
        key: "accountLinkTemplate",
        label: "Onboarding URL template",
        secret: false,
        required: false,
        hint: "https://provider.com/onboard/{accountId}",
      },
      {
        key: "accountPayoutsEnabledPath",
        label: "Payouts enabled path",
        secret: false,
        required: false,
        hint: "data.payouts_enabled",
      },
      {
        key: "accountChargesEnabledPath",
        label: "Charges enabled path",
        secret: false,
        required: false,
        hint: "data.charges_enabled",
      },
      {
        key: "accountStatusPath",
        label: "Account status path",
        secret: false,
        required: false,
        hint: "data.status",
      },
      {
        key: "accountDisabledReasonPath",
        label: "Disabled reason path",
        secret: false,
        required: false,
        hint: "data.disabled_reason",
      },
      { key: "webhookSecret", label: "Webhook secret", secret: true, required: false },
      {
        key: "signatureHeader",
        label: "Signature header",
        secret: false,
        required: false,
        hint: "X-Signature",
      },
      {
        key: "signatureAlgorithm",
        label: "Signature algorithm",
        secret: false,
        required: false,
        hint: "sha256",
      },
      {
        key: "fieldMappings",
        label: "Webhook field mappings (JSON)",
        secret: false,
        required: true,
        hint: '{"orderId": "data.order_id", "amount": "data.amount", "currency": "data.currency", "status": "data.status", "subscriptionId": "data.subscription_id"}',
      },
      {
        key: "bodyFormat",
        label: "Webhook body format",
        secret: false,
        required: false,
        hint: '"json" (default) or "form"',
      },
    ],
    publicConfigFields: [
      {
        key: "checkoutUrl",
        label: "Static checkout URL (no API call)",
        hint: "Used when baseUrl/checkoutPath are empty",
      },
      { key: "checkoutUrlOrderIdParam", label: "Order id query param", hint: "order_id" },
      {
        key: "checkoutUrlExtraParams",
        label: "Extra query params (JSON)",
        hint: '{"amount": "{amount}"}',
      },
      { key: "successUrlParam", label: "Success URL query param", hint: "success_url" },
      { key: "cancelUrlParam", label: "Cancel URL query param", hint: "cancel_url" },
      {
        key: "statusMappings",
        label: "Webhook status mappings (JSON)",
        hint: '{"success": ["paid"], "failed": ["failed"], "refunded": ["refunded"], "subscriptionActive": ["active"]}',
      },
      {
        key: "statusPaidStates",
        label: "Settled states for status lookup (JSON)",
        hint: '["paid", "succeeded"]',
      },
      { key: "eventIdField", label: "Event id path", hint: "id" },
      { key: "eventTypeField", label: "Event type path", hint: "type" },
      {
        key: "payoutSuccessStates",
        label: "Settled payout states (JSON)",
        hint: '["paid", "succeeded"]',
      },
      {
        key: "payoutPendingStates",
        label: "Pending payout states (JSON)",
        hint: '["pending", "processing"]',
      },
    ],
  },

  async createCheckout(credentials, request: CheckoutRequest): Promise<CheckoutResponse> {
    const publicConfig = request.publicConfig as RestApiPublicConfig;
    const vars = buildVariables(request);

    // Mode 1: no API call configured, build the provider redirect from a URL.
    if (!credentials.baseUrl || !credentials.checkoutPath) {
      if (!publicConfig.checkoutUrl) {
        throw badRequest("Configure either baseUrl + checkoutPath, or a static checkoutUrl");
      }
      assertPublicHttps(publicConfig.checkoutUrl);
      const url = new URL(publicConfig.checkoutUrl);
      if (publicConfig.checkoutUrlOrderIdParam) {
        url.searchParams.set(
          publicConfig.checkoutUrlOrderIdParam,
          request.metadata.orderId ?? request.metadata.subscriptionId ?? "",
        );
      }
      for (const [key, template] of Object.entries(publicConfig.checkoutUrlExtraParams ?? {})) {
        url.searchParams.set(key, render(template, vars));
      }
      if (publicConfig.successUrlParam)
        url.searchParams.set(publicConfig.successUrlParam, request.successUrl);
      if (publicConfig.cancelUrlParam)
        url.searchParams.set(publicConfig.cancelUrlParam, request.cancelUrl);

      const reference =
        request.metadata.orderId ?? request.metadata.subscriptionId ?? `ref-${Date.now()}`;
      return {
        sessionId: `rest-${reference}-${Date.now()}`,
        redirectUrl: url.toString(),
        providerReference: reference,
      };
    }

    // Mode 2: call the provider API, then read the redirect from the response.
    const endpoint = endpointFor(credentials.baseUrl, credentials.checkoutPath);
    const headers = authHeaders(credentials, vars, endpoint);
    const method = credentials.httpMethod ?? "POST";
    const body =
      method === "GET" || !credentials.bodyTemplate
        ? undefined
        : JSON.stringify(renderJson(credentials.bodyTemplate, vars));

    const payload = await callProvider(endpoint, method, headers, body);

    const reference =
      asString(getPath(payload, credentials.referencePath)) ??
      request.metadata.orderId ??
      request.metadata.subscriptionId ??
      `rest-${Date.now()}`;

    const redirectUrl = credentials.redirectUrlTemplate
      ? render(credentials.redirectUrlTemplate, { ...vars, reference })
      : asString(getPath(payload, credentials.redirectUrlPath));

    if (!redirectUrl) {
      throw serviceUnavailable(
        "Gateway response did not contain a redirect URL. Check redirectUrlPath.",
      );
    }

    const finalUrl = new URL(redirectUrl);
    if (publicConfig.successUrlParam)
      finalUrl.searchParams.set(publicConfig.successUrlParam, request.successUrl);
    if (publicConfig.cancelUrlParam)
      finalUrl.searchParams.set(publicConfig.cancelUrlParam, request.cancelUrl);

    return {
      sessionId: asString(getPath(payload, "id")) ?? `rest-${reference}`,
      redirectUrl: finalUrl.toString(),
      providerReference: reference,
    };
  },

  /**
   * Ask the provider whether a reference settled, so a buyer can be confirmed
   * even before the webhook lands. Fully configured from the dashboard.
   */
  async getPaymentStatus(credentials, reference: string): Promise<PaymentStatusResult> {
    if (!credentials.baseUrl || !credentials.statusPath || !credentials.statusValuePath) {
      // No status API configured: the webhook remains the source of truth.
      return { paid: false };
    }

    const path = render(credentials.statusPath, { reference });
    const endpoint = endpointFor(credentials.baseUrl, path);
    const headers = authHeaders(credentials, { reference }, endpoint);

    let payload: unknown;
    try {
      payload = await callProvider(endpoint, "GET", headers);
    } catch (error) {
      logger.warn({ err: error, reference }, "Payment status lookup failed");
      return { paid: false };
    }

    const raw = getPath(payload, credentials.statusValuePath);
    // Some providers return a boolean flag instead of a status string.
    if (typeof raw === "boolean") {
      return { paid: raw, reference: asString(getPath(payload, credentials.statusReferencePath)) };
    }

    const status = asString(raw)?.toLowerCase();
    const paidStates = DEFAULT_PAID_STATES;
    return {
      paid: Boolean(status && paidStates.includes(status)),
      reference: asString(getPath(payload, credentials.statusReferencePath)),
      amountCents: asNumber(getPath(payload, "amount")),
      currencyCode: asString(getPath(payload, "currency"))?.toUpperCase(),
    };
  },

  async refund(credentials, request: RefundRequest): Promise<RefundResponse> {
    if (!credentials.baseUrl || !credentials.refundPath) {
      return {
        refundId: `rest-rf-${Date.now()}`,
        status: "pending",
        amountCents: request.amountCents,
      };
    }

    const vars: Record<string, string> = {
      reference: request.providerReference,
      amount: String(request.amountCents),
      amountDecimal: (request.amountCents / 100).toFixed(2),
      reason: request.reason ?? "requested_by_customer",
    };
    const endpoint = endpointFor(credentials.baseUrl, credentials.refundPath);
    const headers = authHeaders(credentials, vars, endpoint);
    const payload = await callProvider(
      endpoint,
      "POST",
      headers,
      credentials.refundBodyTemplate
        ? JSON.stringify(renderJson(credentials.refundBodyTemplate, vars))
        : JSON.stringify({ reference: request.providerReference, amount: request.amountCents }),
    );

    return {
      refundId: asString(getPath(payload, credentials.refundIdPath)) ?? `rest-rf-${Date.now()}`,
      status: "succeeded",
      amountCents: request.amountCents,
    };
  },

  async createPayout(credentials, request: PayoutRequest): Promise<PayoutResponse> {
    if (!credentials.baseUrl || !credentials.payoutPath) {
      throw serviceUnavailable("This gateway has no payout endpoint configured.");
    }

    const vars: Record<string, string> = {
      amount: String(request.amountCents),
      amountDecimal: (request.amountCents / 100).toFixed(2),
      currency: request.currencyCode,
      currencyLower: request.currencyCode.toLowerCase(),
      destination: request.destinationAccountId,
      reference: request.reference,
      ...request.metadata,
    };

    const endpoint = endpointFor(credentials.baseUrl, credentials.payoutPath);
    const headers = authHeaders(credentials, vars, endpoint);
    const payload = await callProvider(
      endpoint,
      "POST",
      headers,
      credentials.payoutBodyTemplate
        ? JSON.stringify(renderJson(credentials.payoutBodyTemplate, vars))
        : JSON.stringify({
            amount: request.amountCents,
            currency: request.currencyCode,
            account: request.destinationAccountId,
            reference: request.reference,
          }),
    );

    const status = asString(getPath(payload, credentials.payoutStatusPath))?.toLowerCase();
    const settled = ["paid", "succeeded", "completed", "success"];
    const pending = ["pending", "processing", "queued", "in_transit"];

    const resolved: PayoutResponse["status"] = !status
      ? "succeeded"
      : settled.includes(status)
        ? "succeeded"
        : pending.includes(status)
          ? "pending"
          : "failed";

    return {
      transferId: asString(getPath(payload, credentials.payoutIdPath)) ?? request.reference,
      status: resolved,
    };
  },

  async createPayoutAccount(credentials, request: OnboardingRequest): Promise<OnboardingResponse> {
    if (!credentials.baseUrl || !credentials.accountPath) {
      throw serviceUnavailable("This gateway has no seller onboarding endpoint configured.");
    }

    if (request.existingAccountId && credentials.accountLinkTemplate) {
      return {
        accountId: request.existingAccountId,
        url: render(credentials.accountLinkTemplate, {
          accountId: request.existingAccountId,
          returnUrl: request.returnUrl,
          refreshUrl: request.refreshUrl,
        }),
      };
    }

    const vars: Record<string, string> = {
      userId: request.userId,
      email: request.email ?? "",
      country: (request.country ?? "US").toUpperCase(),
      returnUrl: request.returnUrl,
      refreshUrl: request.refreshUrl,
      accountId: request.existingAccountId ?? "",
    };

    const endpoint = endpointFor(credentials.baseUrl, credentials.accountPath);
    const headers = authHeaders(credentials, vars, endpoint);
    const payload = await callProvider(
      endpoint,
      "POST",
      headers,
      credentials.accountBodyTemplate
        ? JSON.stringify(renderJson(credentials.accountBodyTemplate, vars))
        : JSON.stringify({
            email: request.email,
            country: vars.country,
            return_url: request.returnUrl,
            reference: request.userId,
          }),
    );

    const accountId =
      asString(getPath(payload, credentials.accountIdPath)) ?? request.existingAccountId ?? null;
    if (!accountId) {
      throw serviceUnavailable("Gateway did not return an account id. Check accountIdPath.");
    }

    const url = credentials.accountLinkTemplate
      ? render(credentials.accountLinkTemplate, { ...vars, accountId })
      : asString(getPath(payload, credentials.accountLinkPath));

    if (!url) {
      throw serviceUnavailable("Gateway did not return an onboarding URL. Check accountLinkPath.");
    }

    return { accountId, url };
  },

  async getPayoutAccount(credentials, accountId: string): Promise<PayoutAccountStatus> {
    if (!credentials.baseUrl || !credentials.accountPath) {
      return {
        accountId,
        status: "PENDING",
        payoutsEnabled: false,
        chargesEnabled: false,
        disabledReason: null,
      };
    }

    const endpoint = endpointFor(credentials.baseUrl, `${credentials.accountPath}/${accountId}`);
    const headers = authHeaders(credentials, { accountId }, endpoint);
    const payload = await callProvider(endpoint, "GET", headers);

    const payoutsEnabled = asBoolean(getPath(payload, credentials.accountPayoutsEnabledPath));
    const chargesEnabled = asBoolean(getPath(payload, credentials.accountChargesEnabledPath));
    const disabledReason =
      asString(getPath(payload, credentials.accountDisabledReasonPath)) ?? null;
    const rawStatus = asString(getPath(payload, credentials.accountStatusPath))?.toUpperCase();

    const status: PayoutAccountStatus["status"] =
      rawStatus === "ACTIVE" || (payoutsEnabled && chargesEnabled)
        ? "ACTIVE"
        : rawStatus === "RESTRICTED" || disabledReason
          ? "RESTRICTED"
          : "PENDING";

    return { accountId, status, payoutsEnabled, chargesEnabled, disabledReason };
  },

  async handleWebhook(credentials, ctx: WebhookContext): Promise<WebhookResult> {
    const publicConfig = readPublicConfig(ctx);

    if (credentials.webhookSecret && ctx.signature && !ctx.trusted) {
      const ok = verifyHmac(
        ctx.rawBody,
        ctx.signature,
        credentials.webhookSecret,
        credentials.signatureAlgorithm ?? "sha256",
      );
      if (!ok) throw badRequest("Invalid webhook signature");
    }

    let payload: unknown;
    try {
      payload = parsePayload(ctx.rawBody, credentials.bodyFormat ?? "json");
    } catch {
      throw badRequest("Invalid webhook body");
    }

    const mappings = credentials.fieldMappings ?? {};
    const orderId = asString(getPath(payload, mappings.orderId));
    const subscriptionId = asString(getPath(payload, mappings.subscriptionId));
    const providerSubscriptionId = asString(getPath(payload, mappings.providerSubscriptionId));
    const providerReference = asString(getPath(payload, mappings.reference));
    const amountCents = asNumber(getPath(payload, mappings.amount));
    const currencyRaw = asString(getPath(payload, mappings.currency));
    const currencyCode = currencyRaw ? currencyRaw.toUpperCase() : undefined;
    const status = asString(getPath(payload, mappings.status));
    const periodEnd = parsePeriodEnd(getPath(payload, mappings.periodEnd));
    const refundAmountCents = mappings.refundAmount
      ? asNumber(getPath(payload, mappings.refundAmount))
      : amountCents;

    const eventId =
      asString(getPath(payload, publicConfig.eventIdField)) ??
      providerReference ??
      `rest-${orderId ?? subscriptionId ?? "unknown"}-${Date.now()}`;
    const type = asString(getPath(payload, publicConfig.eventTypeField)) ?? "rest.webhook";

    const kind = resolveKind(status, publicConfig.statusMappings);
    if (kind === "unknown") {
      logger.info({ status, eventId }, "REST webhook: unmapped status");
      return { eventId, type, action: { kind: "unknown", orderId, subscriptionId } };
    }

    if (kind === "subscription_active" || kind === "subscription_canceled") {
      return {
        eventId,
        type,
        action: {
          kind,
          subscriptionId,
          providerSubscriptionId,
          providerReference: providerReference ?? eventId,
          periodEnd,
          amountCents,
          currencyCode,
        },
      };
    }

    if (!orderId) return { eventId, type, action: { kind: "unknown" } };

    return {
      eventId,
      type,
      action: {
        kind,
        orderId,
        amountCents,
        currencyCode,
        ...(kind === "refunded" ? { refundAmountCents: refundAmountCents ?? amountCents } : {}),
      },
    };
  },

  async validateCredentials(credentials: RestApiCredentials): Promise<void> {
    if (!credentials.fieldMappings || typeof credentials.fieldMappings !== "object") {
      throw badRequest("fieldMappings must be a JSON object", { field: "fieldMappings" });
    }
    if (!credentials.fieldMappings.orderId && !credentials.fieldMappings.subscriptionId) {
      throw badRequest("fieldMappings needs an orderId or subscriptionId path", {
        field: "fieldMappings",
      });
    }
    if (!credentials.fieldMappings.status) {
      throw badRequest("fieldMappings must include a status path", {
        field: "fieldMappings.status",
      });
    }
    if (credentials.baseUrl) assertPublicHttps(credentials.baseUrl);

    for (const key of [
      "bodyTemplate",
      "refundBodyTemplate",
      "payoutBodyTemplate",
      "accountBodyTemplate",
    ] as const) {
      const template = credentials[key];
      if (!template) continue;
      try {
        JSON.parse(template);
      } catch {
        throw badRequest(`${key} must be valid JSON`, { field: key });
      }
    }

    if (
      credentials.baseUrl &&
      credentials.checkoutPath &&
      !credentials.redirectUrlPath &&
      !credentials.redirectUrlTemplate
    ) {
      throw badRequest(
        "Set redirectUrlPath or redirectUrlTemplate so the buyer can be redirected",
        {
          field: "redirectUrlPath",
        },
      );
    }
    if (credentials.statusPath && !credentials.statusValuePath) {
      throw badRequest("Set statusValuePath so payment status can be read", {
        field: "statusValuePath",
      });
    }
    if (credentials.payoutPath && !credentials.payoutIdPath) {
      throw badRequest("Set payoutIdPath so transfers can be reconciled", {
        field: "payoutIdPath",
      });
    }
  },
};
