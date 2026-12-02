
import type { PrismaClient } from "@prisma/client";

/**
 * Currency Seed
 *
 * Rules:
 * 1. USD is created as active and default.
 * 2. Other currencies are created as inactive.
 * 3. Existing currencies are never overwritten.
 * 4. Stripe support is configured per currency.
 * 5. Exactly one default currency is maintained.
 * 6. USD is used as fallback if no default exists.
 */

interface CurrencySeed {
  code: string;
  name: string;
  symbol: string;
  decimals: number;
  isActive?: boolean;
  isDefault?: boolean;
  stripeSupported: boolean;
  sortOrder: number;
}

const CURRENCIES: CurrencySeed[] = [
  // Major international currencies
  {
    code: "USD",
    name: "US Dollar",
    symbol: "$",
    decimals: 2,
    isActive: true,
    isDefault: true,
    stripeSupported: true,
    sortOrder: 0,
  },
  {
    code: "EUR",
    name: "Euro",
    symbol: "€",
    decimals: 2,
    stripeSupported: true,
    sortOrder: 1,
  },
  {
    code: "GBP",
    name: "British Pound",
    symbol: "£",
    decimals: 2,
    stripeSupported: true,
    sortOrder: 2,
  },
  {
    code: "CAD",
    name: "Canadian Dollar",
    symbol: "CA$",
    decimals: 2,
    stripeSupported: true,
    sortOrder: 3,
  },
  {
    code: "AUD",
    name: "Australian Dollar",
    symbol: "A$",
    decimals: 2,
    stripeSupported: true,
    sortOrder: 4,
  },

  // Middle East currencies
  {
    code: "EGP",
    name: "Egyptian Pound",
    symbol: "E£",
    decimals: 2,
    stripeSupported: true,
    sortOrder: 10,
  },
  {
    code: "SAR",
    name: "Saudi Riyal",
    symbol: "﷼",
    decimals: 2,
    stripeSupported: true,
    sortOrder: 11,
  },
  {
    code: "AED",
    name: "UAE Dirham",
    symbol: "د.إ",
    decimals: 2,
    stripeSupported: true,
    sortOrder: 12,
  },
  {
    code: "BHD",
    name: "Bahraini Dinar",
    symbol: ".د.ب",
    decimals: 3,
    stripeSupported: false,
    sortOrder: 13,
  },
  {
    code: "KWD",
    name: "Kuwaiti Dinar",
    symbol: "د.ك",
    decimals: 3,
    stripeSupported: false,
    sortOrder: 14,
  },
  {
    code: "QAR",
    name: "Qatari Riyal",
    symbol: "ر.ق",
    decimals: 2,
    stripeSupported: false,
    sortOrder: 15,
  },
  {
    code: "OMR",
    name: "Omani Rial",
    symbol: "ر.ع.",
    decimals: 3,
    stripeSupported: false,
    sortOrder: 16,
  },

  // Asia currencies
  {
    code: "INR",
    name: "Indian Rupee",
    symbol: "₹",
    decimals: 2,
    stripeSupported: true,
    sortOrder: 20,
  },
  {
    code: "JPY",
    name: "Japanese Yen",
    symbol: "¥",
    decimals: 0,
    stripeSupported: true,
    sortOrder: 21,
  },
];

const DEFAULT_CURRENCY_CODE = "USD";

export async function seedCurrencies(
  prisma: PrismaClient
): Promise<number> {
  // Create currencies without modifying existing admin settings.
  for (const currency of CURRENCIES) {
    await prisma.currency.upsert({
      where: {
        code: currency.code,
      },

      update: {},

      create: {
        code: currency.code,
        name: currency.name,
        symbol: currency.symbol,
        decimals: currency.decimals,

        isActive: currency.isActive ?? false,
        isDefault: currency.isDefault ?? false,

        stripeSupported: currency.stripeSupported,

        sortOrder: currency.sortOrder,
      },
    });
  }

  // Check whether a default currency already exists.
  const currentDefault = await prisma.currency.findFirst({
    where: {
      isDefault: true,
    },
    select: {
      code: true,
    },
  });

  // Restore USD as default only if no default exists.
  if (!currentDefault) {
    await prisma.currency.update({
      where: {
        code: DEFAULT_CURRENCY_CODE,
      },
      data: {
        isDefault: true,
        isActive: true,
      },
    });
  }

  return CURRENCIES.length;
}
