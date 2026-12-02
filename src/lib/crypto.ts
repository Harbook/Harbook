import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { env } from "@/config/env";
import { internal, serviceUnavailable } from "@/server/core/errors";

/**
 * Server-only crypto helpers.
 * - AES-256-GCM envelope encryption for admin-stored gateway credentials.
 * - HMAC-SHA256 hashing for refresh/verification/reset tokens (never store raw).
 */

function encryptionKey(): Buffer {
  if (!env.CREDENTIALS_ENCRYPTION_KEY) {
    throw serviceUnavailable("CREDENTIALS_ENCRYPTION_KEY is not configured");
  }
  // Normalize any >=32-char secret into exactly 32 bytes.
  return createHash("sha256").update(env.CREDENTIALS_ENCRYPTION_KEY).digest();
}

/** Encrypt a JSON value → "v1.<iv>.<tag>.<ciphertext>" (all base64url). */
export function encryptJson(value: unknown): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), data.toString("base64url")].join(".");
}

/** Decrypt an envelope produced by encryptJson. */
export function decryptJson<T>(envelope: string): T {
  try {
    const [version, iv, tag, data] = envelope.split(".");
    if (version !== "v1" || !iv || !tag || !data) {
      throw new Error("Malformed envelope");
    }
    const decipher = createDecipheriv(
      "aes-256-gcm",
      encryptionKey(),
      Buffer.from(iv, "base64url"),
    );
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(data, "base64url")),
      decipher.final(),
    ]).toString("utf8");
    return JSON.parse(plaintext) as T;
  } catch (error) {
    throw internal("Failed to decrypt stored credentials", error);
  }
}

/** Deterministic hash for opaque tokens (refresh, email verification, reset). */
export function hashToken(token: string): string {
  return createHmac("sha256", env.TOKEN_HASH_SECRET).update(token).digest("hex");
}

/** Cryptographically secure URL-safe token. */
export function generateSecureToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/** One-time 2FA backup codes, formatted xxxx-xxxx-xxxx (hex). */
export function generateBackupCodes(count = 10): string[] {
  return Array.from({ length: count }, () => {
    const hex = randomBytes(6).toString("hex");
    return `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
  });
}

/** Constant-time string comparison (hex/base64url safe). */
export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}