import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { env } from "@/config/env";
import { serviceUnavailable, internal } from "@/server/core/errors";

/**
 * AES-256-GCM envelope encryption for admin-stored gateway credentials.
 * Never store plaintext API keys in the database — even "test" keys can be
 * reused across projects.
 *
 * Format: "v1.<iv>.<tag>.<ciphertext>" (all segments base64url).
 */

function deriveKey(secret: string): Buffer {
  return createHash("sha256").update(secret).digest();
}

function encryptionKey(): Buffer {
  if (!env.CREDENTIALS_ENCRYPTION_KEY) {
    throw serviceUnavailable("CREDENTIALS_ENCRYPTION_KEY is not configured");
  }
  return deriveKey(env.CREDENTIALS_ENCRYPTION_KEY);
}

export function encryptCredentials(value: unknown): string {
  const key = encryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), data.toString("base64url")].join(".");
}

export function decryptCredentials<T>(envelope: string): T {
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

/**
 * Redacts credential fields before returning them in API responses.
 * Admins see {"secretKey": "••••••••k_live_xxxx"} — never the full value.
 */
export function redactCredential(value: unknown): string {
  if (typeof value !== "string") return "••••••";
  if (value.length <= 8) return "••••••";
  return `••••••${value.slice(-4)}`;
}