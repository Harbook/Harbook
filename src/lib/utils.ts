import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { nanoid } from "nanoid";
import slugify from "slugify";
import { publicEnv } from "@/config/env";
import { SLUG_MAX_LENGTH } from "@/config/constants";
import { isRtlLocale } from "@/i18n/routing";

/** Merge Tailwind classes conditionally. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** Build an absolute URL from a path (for emails, SEO, webhooks). */
export function absoluteUrl(path = "/"): string {
  return new URL(path, publicEnv.NEXT_PUBLIC_APP_URL).toString();
}

/** URL-safe slug; appends a short random suffix when uniqueness is needed. */
export function generateSlug(text: string, withSuffix = false): string {
  const base = slugify(text, { lower: true, strict: true, trim: true }).slice(
    0,
    SLUG_MAX_LENGTH - (withSuffix ? 7 : 0),
  );
  return withSuffix ? `${base}-${nanoid(6).toLowerCase()}` : base || nanoid(8).toLowerCase();
}

/** Truncate text to a maximum length with an ellipsis. */
export function truncate(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  if (maxLength <= 0) return "";

  return `${text.slice(0, maxLength - 1).trimEnd()}…`;
}

export function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

export function isRtl(locale: string): boolean {
  return isRtlLocale(locale);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function safeJsonParse<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
