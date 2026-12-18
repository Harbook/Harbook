/**
 * URL validation helpers.
 *
 * CodeQL flags any DOM attribute that receives a variable (e.g. <img src={url}>)
 * as "DOM text reinterpreted as HTML". The real risk is a `javascript:` scheme
 * or a data URL executing script. This helper rejects anything that is not
 * http(s) or a root-relative asset path, so every consumer gets a clean value.
 */

const SAFE_URL_PATTERN = /^(https?:\/\/|\/)[^\s"'<>]+$/i;
const DANGEROUS_SCHEME = /^\s*(javascript|data|vbscript)\s*:/i;

/**
 * Returns the URL unchanged when it is safe, or `null` otherwise.
 * Use this whenever a user-supplied or server-returned URL is about to reach
 * the DOM (img src, a href, CSS background-image, etc.).
 */
export function sanitizeImageUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (DANGEROUS_SCHEME.test(trimmed)) return null;
  if (!SAFE_URL_PATTERN.test(trimmed)) return null;
  return trimmed;
}

/**
 * Variant that falls back to a placeholder so the UI always renders.
 * Prefer `sanitizeImageUrl` when a missing image should stay invisible.
 */
export function safeImageSrc(
  raw: string | null | undefined,
  fallback = "/placeholder.svg",
): string {
  return sanitizeImageUrl(raw) ?? fallback;
}
