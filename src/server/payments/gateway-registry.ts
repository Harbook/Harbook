import { stripeAdapter } from "./adapters/stripe.adapter";
import { customWebhookAdapter } from "./adapters/custom-webhook.adapter";
import { manualAdapter } from "./adapters/manual.adapter";
import { restApiAdapter } from "./adapters/rest-api.adapter";
import type { AdapterCapabilities, PaymentGatewayAdapter } from "./adapters/types";

/**
 * Adapter registry.
 *
 * Adding a gateway *provider* (Paymob, Tap, Fawry, ...) never requires touching
 * this file: an admin creates a PaymentGateway row that uses the "rest-api" or
 * "custom-webhook" adapter and configures endpoints, credentials and payload
 * mappings from the dashboard.
 *
 * This registry only lists the *integration strategies* the platform knows how
 * to execute. Credentials never live here.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- adapters declare their own credential shapes
const ADAPTER_LIST: PaymentGatewayAdapter<any>[] = [
  stripeAdapter,
  restApiAdapter,
  customWebhookAdapter,
  manualAdapter,
];

export const REGISTRY: ReadonlyMap<string, PaymentGatewayAdapter<any>> = new Map(
  ADAPTER_LIST.map((adapter) => [adapter.key, adapter]),
);

export const ADAPTERS = REGISTRY;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getAdapter(key: string): PaymentGatewayAdapter<any> | undefined {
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
