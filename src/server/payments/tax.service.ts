import { createLogger } from "@/server/core/logger";

const logger = createLogger("payments:tax");

/**
 * Tax calculation service.
 *
 * Currently returns zero tax for all transactions. When tax compliance is
 * needed (EU VAT, US sales tax, etc.), integrate Stripe Tax or a dedicated
 * provider here without changing any caller.
 */

export interface TaxCalculationInput {
  amountCents: number;
  currencyCode: string;
  sellerCountry?: string;
  buyerCountry?: string;
  productType?: "digital" | "physical";
}

export interface TaxCalculationResult {
  taxAmountCents: number;
  taxRateBps: number;
  inclusive: boolean;
  jurisdiction: string | null;
}

export function calculateTax(input: TaxCalculationInput): TaxCalculationResult {
  // Digital goods sold globally — tax responsibility falls on the buyer's
  // local jurisdiction. The platform collects zero tax by default; sellers
  // are responsible for their own tax obligations.
  //
  // Future: plug in Stripe Tax / Avalara / TaxJar here.
  logger.debug(
    { amountCents: input.amountCents, currency: input.currencyCode },
    "Tax calculated (zero — digital goods)",
  );

  return {
    taxAmountCents: 0,
    taxRateBps: 0,
    inclusive: false,
    jurisdiction: null,
  };
}

/**
 * Returns the post-tax amount the buyer pays.
 * For inclusive tax: total stays the same, tax is extracted.
 * For exclusive tax: tax is added on top.
 */
export function calculateTotalWithTax(
  baseAmountCents: number,
  tax: TaxCalculationResult,
): { totalCents: number; taxCents: number } {
  if (tax.inclusive) {
    const taxCents = Math.round((baseAmountCents * tax.taxRateBps) / (10_000 + tax.taxRateBps));
    return { totalCents: baseAmountCents, taxCents };
  }
  return {
    totalCents: baseAmountCents + tax.taxAmountCents,
    taxCents: tax.taxAmountCents,
  };
}
