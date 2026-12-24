import { READING_WORDS_PER_MINUTE } from "@/config/constants";

/** Format minor units as a localized currency string. */
export function formatCurrency(
  amountMinor: number,
  currencyCode: string | null | undefined,
  locale = "en",
  decimals = 2,
): string {
  // Guard against empty / null / undefined currency codes — Intl throws
  // RangeError on an empty string, which would crash the whole render tree.
  const code = (currencyCode ?? "").trim().toUpperCase() || "USD";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: code,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(amountMinor / 10 ** decimals);
}

export function formatNumber(value: number, locale = "en"): string {
  return new Intl.NumberFormat(locale).format(value);
}

export function formatCompact(value: number, locale = "en"): string {
  return new Intl.NumberFormat(locale, { notation: "compact" }).format(value);
}

export function formatDate(
  date: Date | string,
  locale = "en",
  options: Intl.DateTimeFormatOptions = { year: "numeric", month: "short", day: "numeric" },
): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat(locale, options).format(d);
}

/**
 * CHANGE (admin): admin tables (transactions, payouts, webhooks) need the
 * exact moment a charge settled, not just the day. `formatDate` truncates to
 * the calendar date, so a finance admin reviewing two charges minutes apart
 * could not tell them apart. This keeps the same Intl pipeline as formatDate
 * and adds hour + minute in the locale's own convention (12h for ar/en-US,
 * 24h for de/fr), so no manual padding or am/pm handling is needed.
 */
export function formatDateTime(date: Date | string, locale = "en"): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

/** Localized relative time, e.g. "3 hours ago" / "منذ ٣ ساعات". */
export function formatRelativeTime(date: Date | string, locale = "en"): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const diffSeconds = Math.round((d.getTime() - Date.now()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });

  const ranges: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ["year", 31_536_000],
    ["month", 2_592_000],
    ["week", 604_800],
    ["day", 86_400],
    ["hour", 3_600],
    ["minute", 60],
    ["second", 1],
  ];

  for (const [unit, seconds] of ranges) {
    if (Math.abs(diffSeconds) >= seconds || unit === "second") {
      return rtf.format(Math.round(diffSeconds / seconds), unit);
    }
  }
  return rtf.format(0, "second");
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function readingTimeMinutes(wordCount: number): number {
  return Math.max(1, Math.ceil(wordCount / READING_WORDS_PER_MINUTE));
}
