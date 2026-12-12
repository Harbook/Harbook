import { prisma } from "@/server/database/prisma";
import { badRequest, serviceUnavailable } from "@/server/core/errors";
import { assertSupportedDecimals, toMinorUnits } from "@/config/pricing";

export interface ActiveCurrency {
  code: string;
  name: string;
  symbol: string;
  decimals: number;
  isDefault: boolean;
  stripeSupported: boolean;
}

export async function listActiveCurrencies(): Promise<ActiveCurrency[]> {
  const rows = await prisma.currency.findMany({
    where: { isActive: true },
    orderBy: [{ isDefault: "desc" }, { sortOrder: "asc" }, { code: "asc" }],
    select: {
      code: true,
      name: true,
      symbol: true,
      decimals: true,
      isDefault: true,
      stripeSupported: true,
    },
  });
  return rows;
}

export async function getDefaultCurrency(): Promise<ActiveCurrency> {
  const currency = await prisma.currency.findFirst({
    where: { isActive: true, isDefault: true },
    select: {
      code: true,
      name: true,
      symbol: true,
      decimals: true,
      isDefault: true,
      stripeSupported: true,
    },
  });
  if (!currency) throw serviceUnavailable("No default currency is configured");
  return currency;
}

export async function requireActiveCurrency(code: string): Promise<ActiveCurrency> {
  const currency = await prisma.currency.findFirst({
    where: { code: code.toUpperCase(), isActive: true },
    select: {
      code: true,
      name: true,
      symbol: true,
      decimals: true,
      isDefault: true,
      stripeSupported: true,
    },
  });
  if (!currency) throw badRequest("Currency is not enabled", { field: "currencyCode" });
  assertSupportedDecimals(currency.decimals);
  return currency;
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
