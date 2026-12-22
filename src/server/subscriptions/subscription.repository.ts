import type { Prisma, SubscriptionStatus, PlanInterval } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import type { Paginated, PaginationQuery } from "@/types/api.types";

export interface SubscriptionRow {
  id: string;
  userId: string;
  planId: string;
  planKey: string;
  planName: string;
  status: SubscriptionStatus;
  interval: PlanInterval;
  currencyCode: string;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  canceledAt: string | null;
  trialEndsAt: string | null;
  /** CHANGE (dynamic-gateways): provider-agnostic alias of the legacy column. */
  providerSubscriptionId: string | null;
  /** Legacy column name — kept for existing clients. */
  stripeSubscriptionId: string | null;
  createdAt: string;
  updatedAt: string;
}

const INCLUDE_PLAN = { plan: { select: { key: true, name: true } } } as const;

function mapRow(
  row: Prisma.SubscriptionGetPayload<{ include: typeof INCLUDE_PLAN }>,
): SubscriptionRow {
  return {
    id: row.id,
    userId: row.userId,
    planId: row.planId,
    planKey: row.plan.key,
    planName: row.plan.name,
    status: row.status,
    interval: row.interval,
    currencyCode: row.currencyCode,
    currentPeriodStart: row.currentPeriodStart?.toISOString() ?? null,
    currentPeriodEnd: row.currentPeriodEnd?.toISOString() ?? null,
    cancelAtPeriodEnd: row.cancelAtPeriodEnd,
    canceledAt: row.canceledAt?.toISOString() ?? null,
    trialEndsAt: row.trialEndsAt?.toISOString() ?? null,
    providerSubscriptionId: row.stripeSubscriptionId,
    stripeSubscriptionId: row.stripeSubscriptionId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const subscriptionRepository = {
  async findActive(userId: string): Promise<SubscriptionRow | null> {
    const row = await prisma.subscription.findFirst({
      where: {
        userId,
        status: { in: ["ACTIVE", "TRIALING"] },
        OR: [{ currentPeriodEnd: null }, { currentPeriodEnd: { gt: new Date() } }],
      },
      orderBy: { createdAt: "desc" },
      include: INCLUDE_PLAN,
    });
    return row ? mapRow(row) : null;
  },

  async listByUser(userId: string, query: PaginationQuery): Promise<Paginated<SubscriptionRow>> {
    const { page, pageSize, skip, take } = getPagination(query);
    const [rows, total] = await Promise.all([
      prisma.subscription.findMany({
        where: { userId },
        skip,
        take,
        orderBy: { createdAt: "desc" },
        include: INCLUDE_PLAN,
      }),
      prisma.subscription.count({ where: { userId } }),
    ]);
    return paginatedResult(rows.map(mapRow), total, page, pageSize);
  },

  async listAll(
    query: PaginationQuery & { status?: SubscriptionStatus; planId?: string },
  ): Promise<Paginated<SubscriptionRow>> {
    const { page, pageSize, skip, take } = getPagination(query);
    const where: Prisma.SubscriptionWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.planId ? { planId: query.planId } : {}),
    };
    const [rows, total] = await Promise.all([
      prisma.subscription.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: "desc" },
        include: INCLUDE_PLAN,
      }),
      prisma.subscription.count({ where }),
    ]);
    return paginatedResult(rows.map(mapRow), total, page, pageSize);
  },

  async findById(id: string): Promise<SubscriptionRow | null> {
    const row = await prisma.subscription.findUnique({ where: { id }, include: INCLUDE_PLAN });
    return row ? mapRow(row) : null;
  },

  async create(data: {
    userId: string;
    planId: string;
    status: SubscriptionStatus;
    interval: PlanInterval;
    currencyCode: string;
    currentPeriodStart?: Date;
    currentPeriodEnd?: Date;
    trialEndsAt?: Date | null;
    providerSubscriptionId?: string | null;
    stripeSubscriptionId?: string | null;
  }): Promise<SubscriptionRow> {
    const row = await prisma.subscription.create({
      data: {
        userId: data.userId,
        planId: data.planId,
        status: data.status,
        interval: data.interval,
        currencyCode: data.currencyCode,
        currentPeriodStart: data.currentPeriodStart,
        currentPeriodEnd: data.currentPeriodEnd,
        trialEndsAt: data.trialEndsAt ?? null,
        // CHANGE (dynamic-gateways): accepts either name.
        stripeSubscriptionId: data.stripeSubscriptionId ?? data.providerSubscriptionId ?? null,
      },
      include: INCLUDE_PLAN,
    });
    return mapRow(row);
  },

  async update(id: string, data: Prisma.SubscriptionUpdateInput): Promise<SubscriptionRow> {
    const row = await prisma.subscription.update({ where: { id }, data, include: INCLUDE_PLAN });
    return mapRow(row);
  },

  async cancelAtPeriodEnd(id: string): Promise<SubscriptionRow> {
    return this.update(id, { cancelAtPeriodEnd: true });
  },

  async cancelImmediately(id: string): Promise<SubscriptionRow> {
    return this.update(id, { status: "CANCELED", canceledAt: new Date(), cancelAtPeriodEnd: true });
  },
};
