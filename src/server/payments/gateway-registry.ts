import { customWebhookAdapter } from "./adapters/custom-webhook.adapter";
import { manualAdapter } from "./adapters/manual.adapter";
import { restApiAdapter } from "./adapters/rest-api.adapter";
import type { AdapterCapabilities, PaymentGatewayAdapter } from "./adapters/types";

/**
 * Adapter registry - UNIVERSAL ONLY.
 *
 * This registry contains only generic integration strategies:
 * - `rest-api`: Configure any REST-based payment provider (Paymob, Tap, Fawry, PayPal, etc.)
 * - `custom-webhook`: Configure any webhook-based payment provider
 * - `manual`: Bank transfer / manual payment
 *
 * Admins add specific providers (e.g., "Paymob Egypt", "Stripe EU", "Tap Kuwait")
 * from the dashboard by selecting one of these adapters and configuring:
 * - API endpoints
 * - Authentication (API keys, OAuth, etc.)
 * - Request/response field mappings
 * - Webhook event mappings
 *
 * NO provider-specific code is needed. Everything is configured from the UI.
 */
const ADAPTER_LIST: PaymentGatewayAdapter<unknown>[] = [
  restApiAdapter,
  customWebhookAdapter,
  manualAdapter,
];

export const REGISTRY: ReadonlyMap<string, PaymentGatewayAdapter<unknown>> = new Map(
  ADAPTER_LIST.map((adapter) => [adapter.key, adapter]),
);

export const ADAPTERS = REGISTRY;

export function getAdapter(key: string): PaymentGatewayAdapter<unknown> | undefined {
  return REGISTRY.get(key);
}

export interface AdapterInfo {
  key: string;
  name: string;
  capabilities: AdapterCapabilities;
}

/** Used by the admin "Add gateway" form to list available strategies. */
export function listAdapters(): AdapterInfo[] {
  return ADAPTER_LIST.map((adapter) => ({
    key: adapter.key,
    name: adapter.name,
    capabilities: adapter.capabilities,
  }));
}
