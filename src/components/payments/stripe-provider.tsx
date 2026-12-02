"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type Stripe from "stripe";

interface StripeContextValue {
  stripe: Stripe | null;
  loading: boolean;
  error: string | null;
}

const StripeContext = createContext<StripeContextValue | null>(null);

export interface StripeProviderProps {
  publishableKey: string;
  children: ReactNode;
}

/**
 * Loads the Stripe.js script on demand and exposes the initialized Stripe
 * instance via context. Client-side only (no SSR).
 */
export function StripeProvider({ publishableKey, children }: StripeProviderProps) {
  const [stripe, setStripe] = useState<Stripe | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!publishableKey) {
      setError("Stripe publishable key is not configured.");
      setLoading(false);
      return;
    }

    // Already loaded?
    if (typeof window !== "undefined" && (window as unknown as { Stripe?: typeof Stripe }).Stripe) {
      const StripeClass = (window as unknown as { Stripe: typeof Stripe }).Stripe;
      setStripe(new StripeClass(publishableKey));
      setLoading(false);
      return;
    }

    // Load the script.
    const script = document.createElement("script");
    script.src = "https://js.stripe.com/v3/";
    script.async = true;
    script.onload = () => {
      const StripeClass = (window as unknown as { Stripe: typeof Stripe }).Stripe;
      if (StripeClass) {
        setStripe(new StripeClass(publishableKey));
        setLoading(false);
      } else {
        setError("Failed to load Stripe.js");
        setLoading(false);
      }
    };
    script.onerror = () => {
      setError("Failed to load Stripe.js");
      setLoading(false);
    };
    document.head.appendChild(script);

    return () => {
      script.remove();
    };
  }, [publishableKey]);

  return (
    <StripeContext.Provider value={{ stripe, loading, error }}>
      {children}
    </StripeContext.Provider>
  );
}

export function useStripe(): StripeContextValue {
  const ctx = useContext(StripeContext);
  if (!ctx) throw new Error("useStripe must be used within a StripeProvider");
  return ctx;
}