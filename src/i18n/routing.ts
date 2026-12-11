import { defineRouting } from "next-intl/routing";

/**
 * Supported locales. To add a language:
 *  1) add its code here
 *  2) create messages/<code>.json
 *  3) if RTL, add it to rtlLocales
 *
 * Locale resolution order (handled by next-intl middleware):
 *  1. NEXT_LOCALE cookie (user's explicit choice — highest priority)
 *  2. Accept-Language header (browser / device language)
 *  3. defaultLocale
 */
export const routing = defineRouting({
  locales: ["en", "ar"],
  defaultLocale: "en",

  // Always show the locale in the URL: /en/..., /ar/...
  localePrefix: "always",

  // Auto-detect from cookie + Accept-Language header.
  localeDetection: true,

  // Cookie that remembers the user's manual language switch.
  localeCookie: {
    name: "NEXT_LOCALE",
    maxAge: 60 * 60 * 24 * 365, // 1 year
    sameSite: "lax",
  },
});

export type AppLocale = (typeof routing.locales)[number];

export const rtlLocales: readonly string[] = ["ar", "he", "fa", "ur"];

export function isRtlLocale(locale: string): boolean {
  return rtlLocales.includes(locale);
}
