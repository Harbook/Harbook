import { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import type { Paginated, PaginationQuery } from "@/types/api.types";

export type EntitlementTarget = "ARTICLE" | "BOOK";

export interface EntitlementRecord {
  id: string;
  targetType: string;
  targetId: string;
  source: string;
  orderId: string | null;
  subscriptionId: string | null;
  grantedAt: string;
  expiresAt: string | null;
}

function map(row: {
  id: string;
  targetType: string;
  targetId: string;
  source: string;
  orderId: string | null;
  subscriptionId: string | null;
  grantedAt: Date;
  expiresAt: Date | null;
}): EntitlementRecord {
  return {
    id: row.id,
    targetType: row.targetType,
    targetId: row.targetId,
    source: row.source,
    orderId: row.orderId,
    subscriptionId: row.subscriptionId,
    grantedAt: row.grantedAt.toISOString(),
    expiresAt: row.expiresAt?.toISOString() ?? null,
  };
}

/** Active = not revoked and not expired. */
export async function hasEntitlement(
  userId: string,
  targetType: EntitlementTarget,
  targetId: string,
): Promise<boolean> {
  const found = await prisma.entitlement.findFirst({
    where: {
      userId,
      targetType,
      targetId,
      revokedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
    select: { id: true },
  });
  return found !== null;
}

export async function hasActiveSubscription(userId: string): Promise<boolean> {
  const found = await prisma.subscription.findFirst({
    where: {
      userId,
      status: { in: ["ACTIVE", "TRIALING"] },
      OR: [{ currentPeriodEnd: null }, { currentPeriodEnd: { gt: new Date() } }],
    },
    select: { id: true },
  });
  return found !== null;
}

export async function grantEntitlement(input: {
  userId: string;
  targetType: EntitlementTarget;
  targetId: string;
  source: "PURCHASE" | "SUBSCRIPTION" | "FREE" | "ADMIN";
  orderId?: string | null;
  subscriptionId?: string | null;
  expiresAt?: Date | null;
}): Promise<EntitlementRecord> {
  const row = await prisma.entitlement.upsert({
    where: {
      userId_targetType_targetId: {
        userId: input.userId,
        targetType: input.targetType,
        targetId: input.targetId,
      },
    },
    update: {
      source: input.source,
      orderId: input.orderId ?? null,
      subscriptionId: input.subscriptionId ?? null,
      expiresAt: input.expiresAt ?? null,
      revokedAt: null,
      grantedAt: new Date(),
    },
    create: {
      userId: input.userId,
      targetType: input.targetType,
      targetId: input.targetId,
      source: input.source,
      orderId: input.orderId ?? null,
      subscriptionId: input.subscriptionId ?? null,
      expiresAt: input.expiresAt ?? null,
    },
  });
  return map(row);
}

export async function revokeEntitlement(
  userId: string,
  targetType: EntitlementTarget,
  targetId: string,
): Promise<void> {
  await prisma.entitlement.updateMany({
    where: { userId, targetType, targetId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function revokeOrderEntitlements(orderId: string): Promise<number> {
  const result = await prisma.entitlement.updateMany({
    where: { orderId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return result.count;
}

export async function listMyEntitlements(
  userId: string,
  query: PaginationQuery,
): Promise<Paginated<EntitlementRecord>> {
  const { page, pageSize, skip, take } = getPagination(query);
  const where: Prisma.EntitlementWhereInput = {
    userId,
    revokedAt: null,
    OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
  };

  const [rows, total] = await Promise.all([
    prisma.entitlement.findMany({ where, skip, take, orderBy: { grantedAt: "desc" } }),
    prisma.entitlement.count({ where }),
  ]);

  return paginatedResult(rows.map(map), total, page, pageSize);
}
