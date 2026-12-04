import type { PaymentGatewayAdapter } from "./adapters/types";
import { stripeAdapter } from "./adapters/stripe.adapter";
import { manualAdapter } from "./adapters/manual.adapter";
import { customWebhookAdapter } from "./adapters/custom-webhook.adapter";

export const ADAPTER_REGISTRY: Record<string, PaymentGatewayAdapter<unknown>> = {
  stripe: stripeAdapter as PaymentGatewayAdapter<unknown>,
  manual: manualAdapter as PaymentGatewayAdapter<unknown>,
  "custom-webhook": customWebhookAdapter as PaymentGatewayAdapter<unknown>,
  // Future adapters (require code, not UI-configurable):
  // paypal: paypalAdapter,
  // paymob: paymobAdapter,
  // hyperpay: hyperpayAdapter,
  // mada: madaAdapter,
};

export function getAdapter(key: string): PaymentGatewayAdapter<unknown> | undefined {
  return ADAPTER_REGISTRY[key];
}

export function listAdapters(): Array<{
  key: string;
  name: string;
  capabilities: PaymentGatewayAdapter<unknown>["capabilities"];
}> {
  return Object.entries(ADAPTER_REGISTRY).map(([key, adapter]) => ({
    key,
    name: adapter.name,
    capabilities: adapter.capabilities,
  }));
}
