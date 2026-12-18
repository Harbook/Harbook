"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export interface Branding {
  appName: string;
  tagline: string;
  logoUrl: string;
  logoLightUrl: string;
  logoDarkUrl: string;
  faviconUrl: string;
  supportEmail: string;
  updatedAt: string | null;
}

const DEFAULT_BRANDING: Branding = {
  appName: "Harbook",
  tagline: "Publish anything. Reach everyone.",
  logoUrl: "/logo.svg",
  logoLightUrl: "/logo-light.svg",
  logoDarkUrl: "/logo-dark.svg",
  faviconUrl: "/logo.svg",
  supportEmail: "support@example.com",
  updatedAt: null,
};

interface BrandingContextValue {
  branding: Branding;
  /**
   * Manual refresh. Called by the admin branding form after a successful
   * save, and by the `storage` listener when another tab saves branding.
   */
  refresh(): Promise<void>;
}

const BrandingContext = createContext<BrandingContextValue | null>(null);

/**
 * Process-wide cache so remounts (route changes, StrictMode double-invoke)
 * never trigger another network round-trip.
 */
let moduleCache: Branding | null = null;
let inFlight: Promise<Branding | null> | null = null;

async function fetchBrandingOnce(): Promise<Branding | null> {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const response = await fetch("/api/v1/branding", { cache: "force-cache" });
      if (!response.ok) return null;
      const payload = (await response.json()) as {
        success?: boolean;
        data?: { branding?: Branding };
      };
      const next = payload.success ? (payload.data?.branding ?? null) : null;
      if (next) moduleCache = next;
      return next;
    } catch {
      return null;
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

/**
 * Branding is rendered on the server and passed in as `initial`.
 *
 * The client NEVER polls. Branding only changes when an admin saves the
 * branding form — that flow calls `refresh()` explicitly, and the admin
 * form also writes to `localStorage` so other open tabs pick up the change
 * via the `storage` event.
 */
export function BrandingProvider({
  initial,
  children,
}: {
  initial?: Branding;
  children: ReactNode;
}) {
  const [branding, setBranding] = useState<Branding>(
    () => initial ?? moduleCache ?? DEFAULT_BRANDING,
  );

  // Keep the module cache in sync with the server-provided initial value
  // (this matters on first paint and on route changes).
  useEffect(() => {
    if (initial) moduleCache = initial;
  }, [initial]);

  const refresh = useCallback(async () => {
    const next = await fetchBrandingOnce();
    if (next) setBranding(next);
  }, []);

  // Cross-tab sync: when an admin saves branding in one tab, the other tabs
  // pick it up automatically via this `storage` event listener.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (event: StorageEvent) => {
      if (event.key === "branding-updated-at" && event.newValue) {
        moduleCache = null; // force a fresh fetch next time
        void refresh();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [refresh]);

  // Side-effects: keep the tab title and favicon in sync with branding.
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.title = branding.appName;
    const link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
    if (link && branding.faviconUrl) link.href = branding.faviconUrl;
  }, [branding.appName, branding.faviconUrl]);

  const value = useMemo(() => ({ branding, refresh }), [branding, refresh]);
  return <BrandingContext.Provider value={value}>{children}</BrandingContext.Provider>;
}

export function useBranding(): BrandingContextValue {
  const ctx = useContext(BrandingContext);
  if (!ctx) throw new Error("useBranding must be used within <BrandingProvider>");
  return ctx;
}
