import { createLogger } from "@/server/core/logger";

const logger = createLogger("payments:gateway-fee");

export type GatewayFeeType = "FREE" | "FIXED" | "PERCENT" | "FIXED_PLUS_PERCENT";

export interface GatewayFeeConfig {
  feeType: string;
  feeFixedCents: number;
  feePercentBps: number;
  /** Currency the fixed component is denominated in. */
  feeCurrencyCode: string | null;
}

export interface GatewayFeeBreakdown {
  /** Total provider cost for this charge, in the order currency. */
  feeCents: number;
  fixedCents: number;
  percentCents: number;
  /** True when the fixed component was skipped due to a currency mismatch. */
  fixedSkipped: boolean;
}

/**
 * Provider processing cost for a charge.
 *
 * This is what the gateway charges the platform — it is recorded for reporting
 * and margin analysis, and never silently changes the buyer's total or the
 * seller's snapshot net. Passing it on is a separate, explicit product decision.
 *
 * A fixed component denominated in another currency cannot be converted without
 * an FX source, so it is skipped and flagged instead of being guessed.
 */
export function calcGatewayFee(
  amountCents: number,
  config: GatewayFeeConfig,
  currencyCode: string,
): GatewayFeeBreakdown {
  const empty: GatewayFeeBreakdown = {
    feeCents: 0,
    fixedCents: 0,
    percentCents: 0,
    fixedSkipped: false,
  };
  if (amountCents <= 0) return empty;

  const type = (config.feeType ?? "FREE").toUpperCase() as GatewayFeeType;
  if (type === "FREE") return empty;

  const usesFixed = type === "FIXED" || type === "FIXED_PLUS_PERCENT";
  const usesPercent = type === "PERCENT" || type === "FIXED_PLUS_PERCENT";

  let fixedCents = 0;
  let fixedSkipped = false;
  if (usesFixed) {
    const sameCurrency =
      !config.feeCurrencyCode ||
      config.feeCurrencyCode.toUpperCase() === currencyCode.toUpperCase();
    if (sameCurrency) {
      fixedCents = Math.max(0, Math.round(config.feeFixedCents));
    } else {
      fixedSkipped = true;
      logger.warn(
        { feeCurrency: config.feeCurrencyCode, orderCurrency: currencyCode },
        "Gateway fixed fee is in a different currency; skipping the fixed component",
      );
    }
  }

  const bps = Math.min(Math.max(0, config.feePercentBps), 10_000);
  const percentCents = usesPercent ? Math.round((amountCents * bps) / 10_000) : 0;

  // A provider cost can never exceed the charge itself.
  const feeCents = Math.min(amountCents, fixedCents + percentCents);

  return { feeCents, fixedCents, percentCents, fixedSkipped };
}
