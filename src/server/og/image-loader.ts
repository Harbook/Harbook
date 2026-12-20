/**
 * Fetches external images and converts them to Data URIs for Satori.
 *
 * Satori (the engine behind next/og) cannot reliably fetch external URLs
 * at render time. This loader fetches the image server-side and embeds
 * it as a base64 data URI.
 *
 * Includes:
 * - In-memory cache (5 minutes) to avoid re-fetching on every OG request
 * - Timeout (4 seconds) to prevent hanging renders
 * - Size limit (2 MB) to keep the final PNG reasonable
 */

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const FETCH_TIMEOUT_MS = 4_000;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

interface CachedImage {
  dataUri: string;
  expiresAt: number;
}

const imageCache = new Map<string, CachedImage>();

/**
 * Resolves a potentially relative URL to an absolute one.
 */
function resolveUrl(url: string): string {
  if (url.startsWith("http://") || url.startsWith("https://")) {
    return url;
  }
  // Relative path — resolve against the app URL
  const base =
    process.env.NEXT_PUBLIC_APP_URL ??
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");
  return new URL(url, base).toString();
}

/**
 * Optionally downscale a Cloudinary image by injecting transform params.
 * This reduces fetch time and final image size.
 */
function optimizeCloudinaryUrl(url: string, maxWidth: number): string {
  try {
    const parsed = new URL(url);
    if (parsed.hostname === "res.cloudinary.com" && url.includes("/upload/")) {
      // Inject width limit transformation
      return url.replace("/upload/", `/upload/w_${maxWidth},c_limit,q_auto,f_auto/`);
    }
  } catch {
    // Not a Cloudinary URL or malformed — return as-is
  }
  return url;
}

/**
 * Fetch an image and return a base64 Data URI.
 * Returns null if the image cannot be loaded.
 */
export async function loadOgImage(
  url: string | null | undefined,
  maxWidth = 600,
): Promise<string | null> {
  if (!url) return null;

  const absoluteUrl = resolveUrl(url);

  // Check cache first
  const cached = imageCache.get(absoluteUrl);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.dataUri;
  }

  // Optimize Cloudinary URLs before fetching
  const fetchUrl = optimizeCloudinaryUrl(absoluteUrl, maxWidth);

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    const response = await fetch(fetchUrl, {
      signal: controller.signal,
      headers: { Accept: "image/*" },
    });
    clearTimeout(timeout);

    if (!response.ok) return null;

    const contentType = response.headers.get("content-type");
    if (!contentType || !contentType.startsWith("image/")) return null;

    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > MAX_IMAGE_BYTES) return null;

    const base64 = Buffer.from(buffer).toString("base64");
    const dataUri = `data:${contentType.split(";")[0]};base64,${base64}`;

    // Store in cache
    imageCache.set(absoluteUrl, { dataUri, expiresAt: Date.now() + CACHE_TTL_MS });

    // Periodic cleanup
    if (imageCache.size > 200) {
      const now = Date.now();
      for (const [key, value] of imageCache) {
        if (value.expiresAt <= now) imageCache.delete(key);
      }
    }

    return dataUri;
  } catch {
    return null;
  }
}

/**
 * Load multiple images in parallel.
 */
export async function loadOgImages(
  urls: Record<string, string | null | undefined>,
  maxWidth = 600,
): Promise<Record<string, string | null>> {
  const entries = Object.entries(urls);
  const results = await Promise.all(
    entries.map(([, url]) => loadOgImage(url, maxWidth)),
  );
  const output: Record<string, string | null> = {};
  entries.forEach(([key], index) => {
    output[key] = results[index]!;
  });
  return output;
}