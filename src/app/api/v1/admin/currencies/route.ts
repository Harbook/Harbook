import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { created, ok } from "@/server/core/response";
import { parseBody, z } from "@/server/core/validation";
import { badRequest, notFound } from "@/server/core/errors";
import { assertSupportedDecimals } from "@/config/pricing";
import { invalidateCurrencySupportCache } from "@/server/marketplace/pricing.service";

const CODE_PATTERN = /^[A-Z]{3}$/;

const createSchema = z.object({
  code: z.string().trim().toUpperCase().regex(CODE_PATTERN, "Must be 3 uppercase letters"),
  name: z.string().trim().min(1).max(80),
  symbol: z.string().trim().min(1).max(8),
  decimals: z.coerce.number().int().min(0).max(4),
  isActive: z.boolean().default(false),
  isDefault: z.boolean().default(false),
  /**
   * CHANGE (dynamic-gateways): legacy column, kept so existing rows and callers
   * keep working. It is NO LONGER the source of truth for "can we charge in
   * this currency" — that is computed from PaymentGateway.supportedCurrencies.
   */
  stripeSupported: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).default(0),
});

const updateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  symbol: z.string().trim().min(1).max(8).optional(),
  decimals: z.coerce.number().int().min(0).max(4).optional(),
  isActive: z.boolean().optional(),
  isDefault: z.boolean().optional(),
  stripeSupported: z.boolean().optional(),
  sortOrder: z.coerce.number().int().min(0).optional(),
});

/** Normalises a Json column into an uppercase currency list. */
function currencyList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === "string").map((v) => v.toUpperCase())
    : [];
}

export const GET = withApi(
  async () => {
    const [rows, gateways] = await Promise.all([
      prisma.currency.findMany({
        orderBy: [{ isDefault: "desc" }, { sortOrder: "asc" }, { code: "asc" }],
      }),
      // CHANGE (dynamic-gateways): support is derived from the gateways the
      // admin actually configured, never from a provider-named column.
      prisma.paymentGateway.findMany({
        where: { isEnabled: true, supportsPayments: true },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        select: {
          key: true,
          name: true,
          logoUrl: true,
          mode: true,
          supportedCurrencies: true,
          credentialsEncrypted: true,
        },
      }),
    ]);

    const providers = gateways.map((gateway) => ({
      key: gateway.key,
      name: gateway.name,
      logoUrl: gateway.logoUrl,
      mode: gateway.mode,
      isReady: gateway.credentialsEncrypted !== null,
      currencies: currencyList(gateway.supportedCurrencies),
    }));

    const currencies = rows.map((row) => {
      // An empty list means "every enabled currency" — same rule checkout uses.
      const supporting = providers.filter(
        (provider) => provider.currencies.length === 0 || provider.currencies.includes(row.code),
      );
      return {
        ...row,
        /** Providers that can actually charge in this currency right now. */
        supportedBy: supporting.map((provider) => ({
          key: provider.key,
          name: provider.name,
          logoUrl: provider.logoUrl,
          mode: provider.mode,
          isReady: provider.isReady,
        })),
        readyCount: supporting.filter((provider) => provider.isReady).length,
        /** True when at least one configured provider accepts this currency. */
        isChargeable: supporting.some((provider) => provider.isReady),
      };
    });

    return ok({ currencies, providers });
  },
  { auth: true, permissions: ["admin:finance"] },
);

export const POST = withApi(
  async (req: NextRequest) => {
    const input = await parseBody(req, createSchema);
    assertSupportedDecimals(input.decimals);

    const existing = await prisma.currency.findUnique({ where: { code: input.code } });
    if (existing) throw badRequest("Currency already exists", { field: "code" });

    // Enforce single default.
    if (input.isDefault) {
      await prisma.currency.updateMany({
        where: { isDefault: true, NOT: { code: input.code } },
        data: { isDefault: false },
      });
    }

    const currency = await prisma.currency.create({ data: input });
    // CHANGE (dynamic-gateways): a newly active currency enters the set the
    // pricing census answers about; a new default changes labels everywhere.
    invalidateCurrencySupportCache();
    return created({ currency });
  },
  {
    auth: true,
    permissions: ["admin:finance"],
    rateLimit: { limit: 20, windowSeconds: 60, name: "admin:currencies:create" },
  },
);

export const PATCH = withApi(
  async (req: NextRequest) => {
    const input = await parseBody(
      req,
      z.object({ code: z.string().length(3) }).merge(updateSchema),
    );
    if (input.decimals !== undefined) assertSupportedDecimals(input.decimals);

    const existing = await prisma.currency.findUnique({ where: { code: input.code } });
    if (!existing) throw notFound("Currency not found");

    if (input.isDefault) {
      await prisma.currency.updateMany({
        where: { isDefault: true, NOT: { code: input.code } },
        data: { isDefault: false },
      });
    }

    const { code, ...data } = input;
    const updated = await prisma.currency.update({ where: { code }, data });
    // CHANGE (dynamic-gateways): toggling isActive or isDefault changes which
    // currencies requireActiveCurrency accepts and which one is the fallback.
    invalidateCurrencySupportCache();
    return ok({ currency: updated });
  },
  {
    auth: true,
    permissions: ["admin:finance"],
    rateLimit: { limit: 60, windowSeconds: 60, name: "admin:currencies:update" },
  },
);

export const DELETE = withApi(
  async (req: NextRequest) => {
    const { code } = await parseBody(req, z.object({ code: z.string().length(3) }));
    const existing = await prisma.currency.findUnique({
      where: { code },
      select: {
        code: true,
        isDefault: true,
        _count: { select: { articles: true, books: true, products: true, orders: true } },
      },
    });
    if (!existing) throw notFound("Currency not found");
    if (existing.isDefault) throw badRequest("Cannot delete the default currency");
    if (
      existing._count.articles +
        existing._count.books +
        existing._count.products +
        existing._count.orders >
      0
    ) {
      throw badRequest("Cannot delete a currency that is in use. Deactivate it instead.");
    }
    await prisma.currency.delete({ where: { code } });
    invalidateCurrencySupportCache();
    return ok({ deleted: true });
  },
  { auth: true, permissions: ["admin:finance"] },
);
