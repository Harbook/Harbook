"use client";

import { useEffect } from "react";
import { ApiClientError } from "@/lib/api-client";
import { useAuthContext, type AuthStatus } from "@/components/providers/auth-provider";
import { usePathname, useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

export function useAuth() {
  return useAuthContext();
}

/** Client-side guard for pages that require login (middleware is the real gate). */
export function useRequireAuth(): AuthStatus {
  const { status } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [status, router, pathname]);

  return status;
}

// ----------------------------- Helpers -----------------------------

export const TWO_FACTOR_STORAGE_KEY = "up_2fa_challenge";

const localePrefix = new RegExp(`^/(${routing.locales.join("|")})(?=/|$)`);

/** Validate + normalize a post-login redirect target (locale-stripped, local only). */
export function normalizeNextPath(
  value: string | null | undefined,
  fallback = "/dashboard",
): string {
  if (!value) return fallback;
  const stripped = value.replace(localePrefix, "") || "/";
  if (!/^\/(?!\/)/.test(stripped) || stripped.startsWith("/api")) return fallback;
  return stripped;
}

/** Map an API error to a translation key for form-level banners. */
export function authErrorKey(error: unknown): string {
  if (error instanceof ApiClientError) {
    switch (error.code) {
      case "NETWORK_ERROR":
        return "errors.networkError";
      case "UNAUTHORIZED":
        return "auth.invalidCredentials";
      case "RATE_LIMITED":
      case "QUOTA_EXCEEDED":
        return "errors.rateLimited";
      case "VALIDATION_ERROR":
        return "errors.validation";
      case "FORBIDDEN":
        return "errors.forbiddenDesc";
      default:
        return "errors.generic";
    }
  }
  return "errors.generic";
}

/** Extract per-field server validation errors for react-hook-form setError. */
export function fieldErrorsFrom(error: unknown): Array<{ name: string; message: string }> {
  if (!(error instanceof ApiClientError)) return [];
  const details = error.details;
  if (!details || typeof details !== "object" || Array.isArray(details)) return [];
  const result: Array<{ name: string; message: string }> = [];
  for (const [name, value] of Object.entries(details as Record<string, unknown>)) {
    const message = Array.isArray(value) ? value[0] : value;
    if (typeof message === "string") result.push({ name, message });
  }
  return result;
}
