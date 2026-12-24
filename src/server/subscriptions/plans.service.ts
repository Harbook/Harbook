import { prisma } from "@/server/database/prisma";
import { badRequest, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { createLogger } from "@/server/core/logger";
import { PLAN_FEATURE_CATALOG } from "@/config/features";
import type { Paginated, PaginationQuery } from "@/types/api.types";

const logger = createLogger("plans-service");

export interface PlanPriceView {
  id: string;
  currencyCode: string;
  interval: "MONTH" | "YEAR";
  amountCents: number;
  /** CHANGE (dynamic-gateways): provider-agnostic alias of the legacy column. */
  providerPriceId: string | null;
  /** Legacy column name — kept for existing clients. */
  stripePriceId: string | null;
  isActive: boolean;
}

export interface PlanView {
  id: string;
  key: string;
  name: string;
  description: string | null;
  features: string[];
  aiMonthlyRequests: number;
  aiMonthlyTokens: number;
  maxBooks: number;
  maxDrafts: number;
  platformFeeBps: number;
  trialDays: number;
  isFeatured: boolean;
  isActive: boolean;
  sortOrder: number;
  prices: PlanPriceView[];
  createdAt: string;
  updatedAt: string;
}

export interface ListPlansQuery extends PaginationQuery {
  activeOnly?: boolean;
}

function asFeatures(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const allowed = new Set<string>(PLAN_FEATURE_CATALOG.map((f) => f.key));
  return value.filter((v): v is string => typeof v === "string" && allowed.has(v));
}

function mapPlan(row: {
  id: string;
  key: string;
  name: string;
  description: string | null;
  features: unknown;
  aiMonthlyRequests: number;
  aiMonthlyTokens: number;
  maxBooks: number;
  maxDrafts: number;
  platformFeeBps: number;
  trialDays: number;
  isFeatured: boolean;
  isActive: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
  prices: Array<{
    id: string;
    currencyCode: string;
    interval: "MONTH" | "YEAR";
    amountCents: number;
    stripePriceId: string | null;
    isActive: boolean;
  }>;
}): PlanView {
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    description: row.description,
    features: asFeatures(row.features),
    aiMonthlyRequests: row.aiMonthlyRequests,
    aiMonthlyTokens: row.aiMonthlyTokens,
    maxBooks: row.maxBooks,
    maxDrafts: row.maxDrafts,
    platformFeeBps: row.platformFeeBps,
    trialDays: row.trialDays,
    isFeatured: row.isFeatured,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    prices: row.prices.map((p) => ({
      id: p.id,
      currencyCode: p.currencyCode,
      interval: p.interval,
      amountCents: p.amountCents,
      providerPriceId: p.stripePriceId,
      stripePriceId: p.stripePriceId,
      isActive: p.isActive,
    })),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// IMPORTANT: no `as const` — Prisma needs mutable orderBy arrays
const PLAN_SELECT = {
  id: true,
  key: true,
  name: true,
  description: true,
  features: true,
  aiMonthlyRequests: true,
  aiMonthlyTokens: true,
  maxBooks: true,
  maxDrafts: true,
  platformFeeBps: true,
  trialDays: true,
  isFeatured: true,
  isActive: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
  prices: {
    orderBy: [{ currencyCode: "asc" as const }, { interval: "asc" as const }],
    select: {
      id: true,
      currencyCode: true,
      interval: true,
      amountCents: true,
      stripePriceId: true,
      isActive: true,
    },
  },
};

export async function listPlans(query: ListPlansQuery): Promise<Paginated<PlanView>> {
  const { page, pageSize, skip, take } = getPagination(query);
  const where = query.activeOnly ? { isActive: true } : {};

  const [rows, total] = await Promise.all([
    prisma.plan.findMany({
      where,
      skip,
      take,
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: PLAN_SELECT,
    }),
    prisma.plan.count({ where }),
  ]);

  return paginatedResult(rows.map(mapPlan), total, page, pageSize);
}

export async function getPlan(id: string): Promise<PlanView> {
  const row = await prisma.plan.findUnique({ where: { id }, select: PLAN_SELECT });
  if (!row) throw notFound("Plan not found");
  return mapPlan(row);
}

export interface CreatePlanInput {
  key: string;
  name: string;
  description?: string | null;
  features?: string[];
  aiMonthlyRequests?: number;
  aiMonthlyTokens?: number;
  maxBooks?: number;
  maxDrafts?: number;
  platformFeeBps?: number;
  trialDays?: number;
  isFeatured?: boolean;
  isActive?: boolean;
  sortOrder?: number;
  prices?: Array<{
    currencyCode: string;
    interval: "MONTH" | "YEAR";
    amountCents: number;
  }>;
}

const KEY_PATTERN = /^[a-z0-9][a-z0-9-_]{1,38}[a-z0-9]$/;

export async function createPlan(input: CreatePlanInput): Promise<PlanView> {
  if (!KEY_PATTERN.test(input.key)) {
    throw badRequest(
      "Plan key must be lowercase alphanumeric with dashes/underscores (2–40 chars)",
      { field: "key" },
    );
  }
  const existing = await prisma.plan.findUnique({ where: { key: input.key } });
  if (existing) throw badRequest("A plan with this key already exists", { field: "key" });

  const row = await prisma.plan.create({
    data: {
      key: input.key,
      name: input.name,
      description: input.description ?? null,
      features: (input.features ?? []) as never,
      aiMonthlyRequests: input.aiMonthlyRequests ?? 20,
      aiMonthlyTokens: input.aiMonthlyTokens ?? 50_000,
      maxBooks: input.maxBooks ?? 1,
      maxDrafts: input.maxDrafts ?? 10,
      platformFeeBps: input.platformFeeBps ?? 2000,
      trialDays: input.trialDays ?? 0,
      isFeatured: input.isFeatured ?? false,
      isActive: input.isActive ?? true,
      sortOrder: input.sortOrder ?? 0,
      prices: input.prices?.length
        ? {
            create: input.prices.map((p) => ({
              currencyCode: p.currencyCode,
              interval: p.interval,
              amountCents: p.amountCents,
            })),
          }
        : undefined,
    },
    select: PLAN_SELECT,
  });

  logger.info({ planId: row.id, key: row.key }, "Plan created");
  return mapPlan(row);
}

export interface UpdatePlanInput {
  name?: string;
  description?: string | null;
  features?: string[];
  aiMonthlyRequests?: number;
  aiMonthlyTokens?: number;
  maxBooks?: number;
  maxDrafts?: number;
  platformFeeBps?: number;
  trialDays?: number;
  isFeatured?: boolean;
  isActive?: boolean;
  sortOrder?: number;
}

export async function updatePlan(id: string, input: UpdatePlanInput): Promise<PlanView> {
  const existing = await prisma.plan.findUnique({ where: { id } });
  if (!existing) throw notFound("Plan not found");

  const row = await prisma.plan.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.features !== undefined ? { features: input.features as never } : {}),
      ...(input.aiMonthlyRequests !== undefined
        ? { aiMonthlyRequests: input.aiMonthlyRequests }
        : {}),
      ...(input.aiMonthlyTokens !== undefined ? { aiMonthlyTokens: input.aiMonthlyTokens } : {}),
      ...(input.maxBooks !== undefined ? { maxBooks: input.maxBooks } : {}),
      ...(input.maxDrafts !== undefined ? { maxDrafts: input.maxDrafts } : {}),
      ...(input.platformFeeBps !== undefined ? { platformFeeBps: input.platformFeeBps } : {}),
      ...(input.trialDays !== undefined ? { trialDays: input.trialDays } : {}),
      ...(input.isFeatured !== undefined ? { isFeatured: input.isFeatured } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
    },
    select: PLAN_SELECT,
  });

  logger.info({ planId: id }, "Plan updated");
  return mapPlan(row);
}

export async function deletePlan(id: string): Promise<void> {
  // NOTE: Plan has `subscriptions` relation. If your schema names it differently,
  // adjust the `_count` select accordingly.
  const existing = await prisma.plan.findUnique({
    where: { id },
    select: { id: true, _count: { select: { subscriptions: true } } },
  });
  if (!existing) throw notFound("Plan not found");
  if (existing._count.subscriptions > 0) {
    throw badRequest("Cannot delete a plan with active subscriptions. Deactivate it instead.");
  }
  await prisma.$transaction([
    prisma.planPrice.deleteMany({ where: { planId: id } }),
    prisma.plan.delete({ where: { id } }),
  ]);
  logger.info({ planId: id }, "Plan deleted");
}

export async function addPlanPrice(
  planId: string,
  input: { currencyCode: string; interval: "MONTH" | "YEAR"; amountCents: number },
): Promise<PlanPriceView> {
  const plan = await prisma.plan.findUnique({ where: { id: planId } });
  if (!plan) throw notFound("Plan not found");

  const currency = await prisma.currency.findFirst({
    where: { code: input.currencyCode, isActive: true },
  });
  if (!currency) throw badRequest("Currency is not enabled", { field: "currencyCode" });

  const existing = await prisma.planPrice.findUnique({
    where: {
      planId_currencyCode_interval: {
        planId,
        currencyCode: input.currencyCode,
        interval: input.interval,
      },
    },
  });
  if (existing) throw badRequest("This price already exists");

  const created = await prisma.planPrice.create({
    data: {
      planId,
      currencyCode: input.currencyCode,
      interval: input.interval,
      amountCents: input.amountCents,
    },
  });

  return {
    id: created.id,
    currencyCode: created.currencyCode,
    interval: created.interval,
    amountCents: created.amountCents,
    providerPriceId: created.stripePriceId,
    stripePriceId: created.stripePriceId,
    isActive: created.isActive,
  };
}

export async function deletePlanPrice(priceId: string): Promise<void> {
  const price = await prisma.planPrice.findUnique({
    where: { id: priceId },
    select: { id: true, planId: true, currencyCode: true, interval: true },
  });
  if (!price) throw notFound("Plan price not found");

  // Only subscriptions actually billed on this currency/interval block the
  // delete; an unused EUR price must stay removable while USD is in use.
  const activeSubs = await prisma.subscription.count({
    where: {
      planId: price.planId,
      status: { in: ["ACTIVE", "TRIALING"] },
      currencyCode: price.currencyCode,
      interval: price.interval,
    },
  });
  if (activeSubs > 0) {
    throw badRequest("Cannot delete a price with active subscriptions.");
  }

  await prisma.planPrice.delete({ where: { id: priceId } });
  logger.info({ priceId, planId: price.planId }, "Plan price deleted");
}
