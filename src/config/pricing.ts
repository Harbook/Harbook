import { MAX_BPS } from "./constants";

/** Clamp basis points to a valid range (0..10000). */
export function clampBps(bps: number): number {
  if (!Number.isFinite(bps)) return 0;
  return Math.min(Math.max(Math.round(bps), 0), MAX_BPS);
}

/** Platform fee for an amount, given the seller plan's fee in basis points. */
export function calcPlatformFee(amountCents: number, feeBps: number): number {
  return Math.round((amountCents * clampBps(feeBps)) / MAX_BPS);
}

/** What the seller actually earns from a sale. */
export function calcSellerNet(amountCents: number, feeBps: number): number {
  return amountCents - calcPlatformFee(amountCents, feeBps);
}

/** Convert a human amount (e.g. 12.50) to minor units (1250) for a currency. */
export function toMinorUnits(amount: number, decimals: number): number {
  return Math.round(amount * 10 ** decimals);
}

/** Convert minor units back to a human amount. */
export function fromMinorUnits(minor: number, decimals: number): number {
  return minor / 10 ** decimals;
}

/**
 * We only allow decimals of 0 (zero-decimal currencies like JPY) or 2.
 * Stripe expects minor units for 2-decimal currencies and major units for
 * zero-decimal ones — with decimals ∈ {0,2}, minor units are correct for both.
 */
export function assertSupportedDecimals(decimals: number): void {
  if (decimals !== 0 && decimals !== 2) {
    throw new Error(`Unsupported currency decimals: ${decimals}. Use 0 or 2.`);
  }
}

/** Basis points → percent string helper (2000 → "20"). */
export function bpsToPercent(bps: number): string {
  const pct = clampBps(bps) / 100;
  return Number.isInteger(pct) ? String(pct) : pct.toFixed(2);
}
