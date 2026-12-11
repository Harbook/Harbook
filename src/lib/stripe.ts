/**
 * Stripe client utilities.
 * Used by both server-side webhook handlers and client-side checkout flows.
 *
 * IMPORTANT: `env` (server-only) may be `{}` in the browser.
 * `isStripeConfigured()` and `getStripeConfig().mode` are only reliable
 * on the server. On the client, use `publicEnv` directly.
 */

import { env, publicEnv } from "@/config/env";

export interface StripeConfig {
  publishableKey: string | null;
  mode: "live" | "test";
}

export function getStripeConfig(): StripeConfig {
  const publishableKey = publicEnv.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? null;
  // `env` is `{}` on the client, so `secretKey` is undefined there — that's fine,
  // we only use it to derive the mode when running on the server.
  const secretKey = env.STRIPE_SECRET_KEY;
  const mode = secretKey?.startsWith("sk_live_") ? "live" : "test";

  return { publishableKey, mode };
}

export function isStripeConfigured(): boolean {
  // Server-only check. On the client this returns false (env is `{}`).
  return Boolean(env.STRIPE_SECRET_KEY);
}

/**
 * Format a Stripe error message for display.
 * Handles common error codes and provides user-friendly messages.
 */
export function formatStripeError(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code: string }).code;
    const messages: Record<string, string> = {
      card_declined: "Your card was declined. Please try a different payment method.",
      expired_card: "Your card has expired. Please update your payment method.",
      incorrect_cvc: "The security code (CVC) is incorrect.",
      insufficient_funds: "Your card has insufficient funds.",
      processing_error: "A processing error occurred. Please try again.",
    };
    return messages[code] ?? "Payment failed. Please try again.";
  }
  return "An unexpected error occurred. Please try again.";
}
