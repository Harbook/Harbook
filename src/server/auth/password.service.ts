import { compare, hash } from "bcryptjs";

/**
 * Password hashing (bcryptjs — pure JS, works on Vercel serverless).
 * Cost 12: strong enough for 2026, still ~250ms per hash.
 */

const BCRYPT_ROUNDS = 12;

export async function hashPassword(plain: string): Promise<string> {
  return hash(plain, BCRYPT_ROUNDS);
}

/** Returns false for missing hashes (OAuth-only accounts have no password). */
export async function verifyPassword(plain: string, stored: string | null): Promise<boolean> {
  if (!stored) return false;
  try {
    return await compare(plain, stored);
  } catch {
    return false;
  }
}
