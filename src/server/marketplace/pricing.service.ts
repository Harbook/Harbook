import { prisma } from "@/server/database/prisma";
import { badRequest, serviceUnavailable } from "@/server/core/errors";
import { assertSupportedDecimals, toMinorUnits } from "@/config/pricing";

export interface ActiveCurrency {
  code: string;
  name: string;
  symbol: string;
  decimals: number;
  isDefault: boolean;
  /** CHANGE (dynamic-gateways): provider-agnostic alias of the legacy column. */
  providerSupported: boolean;
  /** Legacy Prisma column name — kept so existing clients keep compiling. */
  stripeSupported: boolean;
  /**
   * CHANGE (dynamic-gateways): the real answer to "can we collect in this
   * currency?". Derived from PaymentGateway.supportedCurrencies of the
   * enabled, credentialed payment gateways — never from a provider-named
   * column. An empty gateway list means every enabled currency is accepted,
   * matching the rule checkout.service enforces.
   *
   * This is informational only: product writes must not fail because a
   * gateway was temporarily disabled. Checkout is what refuses the charge.
   */
  chargeable: boolean;
}

/** Row shape returned by Prisma before decoration. */
interface CurrencyRow {
  code: string;
  name: string;
  symbol: string;
  decimals: number;
  isDefault: boolean;
  stripeSupported: boolean;
}

/** CHANGE: one shared select instead of three copies that can drift apart. */
const CURRENCY_SELECT = {
  code: true,
  name: true,
  symbol: true,
  decimals: true,
  isDefault: true,
  stripeSupported: true,
} as const;

function asCurrencyList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === "string").map((v) => v.toUpperCase())
    : [];
}

/**
 * CHANGE (dynamic-gateways): chargeability census, cached briefly.
 *
 * `requireActiveCurrency` runs on every product write and every checkout, so
 * a gateway query per call would stack up. The PaymentGateway table is tiny
 * and only changes when an admin edits it, so a short TTL is safe — admin
 * gateway routes call `invalidateCurrencySupportCache()` right after a write.
 */
const SUPPORT_TTL_MS = 30_000;
let supportCache: { at: number; codes: Set<string> | "all" } | null = null;

/** Called by admin gateway routes after any create/update/delete/credentials write. */
export function invalidateCurrencySupportCache(): void {
  supportCache = null;
}

async function readChargeableCodes(): Promise<Set<string> | "all"> {
  if (supportCache && Date.now() - supportCache.at < SUPPORT_TTL_MS) {
    return supportCache.codes;
  }

  const gateways = await prisma.paymentGateway.findMany({
    where: { isEnabled: true, supportsPayments: true, credentialsEncrypted: { not: null } },
    select: { supportedCurrencies: true },
  });

  const codes = new Set<string>();
  for (const gateway of gateways) {
    const list = asCurrencyList(gateway.supportedCurrencies);
    // An unrestricted gateway makes every enabled currency chargeable.
    if (list.length === 0) {
      supportCache = { at: Date.now(), codes: "all" };
      return "all";
    }
    for (const code of list) codes.add(code);
  }

  supportCache = { at: Date.now(), codes };
  return codes;
}

function decorate(row: CurrencyRow, chargeable: Set<string> | "all"): ActiveCurrency {
  return {
    ...row,
    providerSupported: row.stripeSupported,
    chargeable: chargeable === "all" || chargeable.has(row.code.toUpperCase()),
  };
}

export async function listActiveCurrencies(): Promise<ActiveCurrency[]> {
  const [rows, chargeable] = await Promise.all([
    prisma.currency.findMany({
      where: { isActive: true },
      orderBy: [{ isDefault: "desc" }, { sortOrder: "asc" }, { code: "asc" }],
      select: CURRENCY_SELECT,
    }),
    readChargeableCodes(),
  ]);
  return rows.map((row) => decorate(row, chargeable));
}

export async function getDefaultCurrency(): Promise<ActiveCurrency> {
  const [currency, chargeable] = await Promise.all([
    prisma.currency.findFirst({
      where: { isActive: true, isDefault: true },
      select: CURRENCY_SELECT,
    }),
    readChargeableCodes(),
  ]);
  if (!currency) throw serviceUnavailable("No default currency is configured");
  return decorate(currency, chargeable);
}

/**
 * Gateways without credentials or with payments disabled are excluded from the
 * census above, so `chargeable: false` is an actionable signal for the caller:
 * the currency exists, but nobody can currently collect in it.
 */
export async function requireActiveCurrency(code: string): Promise<ActiveCurrency> {
  const [currency, chargeable] = await Promise.all([
    prisma.currency.findFirst({
      where: { code: code.toUpperCase(), isActive: true },
      select: CURRENCY_SELECT,
    }),
    readChargeableCodes(),
  ]);
  if (!currency) throw badRequest("Currency is not enabled", { field: "currencyCode" });
  assertSupportedDecimals(currency.decimals);
  return decorate(currency, chargeable);
}

export async function priceInputToMinorUnits(
  amount: number,
  currencyCode: string,
): Promise<{ amountCents: number; currency: ActiveCurrency }> {
  const currency = await requireActiveCurrency(currencyCode);
  if (!Number.isFinite(amount) || amount < 0) {
    throw badRequest("Invalid price", { field: "price" });
  }
  return { amountCents: toMinorUnits(amount, currency.decimals), currency };
}
