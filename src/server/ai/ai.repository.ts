import { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import type { Paginated, PaginationQuery } from "@/types/api.types";

export interface AiUsageRecord {
  id: string;
  kind: string;
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number | null;
  success: boolean;
  createdAt: string;
}

function mapUsage(row: {
  id: string;
  kind: string;
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number | null;
  success: boolean;
  createdAt: Date;
}): AiUsageRecord {
  return {
    id: row.id,
    kind: row.kind,
    provider: row.provider,
    model: row.model,
    promptTokens: row.promptTokens,
    completionTokens: row.completionTokens,
    totalTokens: row.totalTokens,
    latencyMs: row.latencyMs,
    success: row.success,
    createdAt: row.createdAt.toISOString(),
  };
}

/** First instant of the current UTC month — the quota period key. */
export function currentPeriodStart(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export const aiRepository = {
  async readPeriod(userId: string, periodStart: Date) {
    return prisma.aiQuotaPeriod.findUnique({
      where: { userId_periodStart: { userId, periodStart } },
      select: { id: true, requestsUsed: true, tokensUsed: true },
    });
  },

  /**
   * Reserve one request slot before the provider is called.
   *
   * The increment is atomic, so two concurrent requests can never both spend
   * the last remaining slot, and a later refund has a real reservation to undo.
   */
  async reserveRequest(userId: string, periodStart: Date) {
    return prisma.aiQuotaPeriod.upsert({
      where: { userId_periodStart: { userId, periodStart } },
      update: { requestsUsed: { increment: 1 } },
      create: { userId, periodStart, requestsUsed: 1, tokensUsed: 0 },
      select: { requestsUsed: true, tokensUsed: true },
    });
  },

  /**
   * Charge tokens for a completed request. The request slot was already
   * reserved by reserveRequest, so this must not increment it again.
   */
  async addTokens(userId: string, periodStart: Date, tokens: number) {
    return prisma.aiQuotaPeriod.upsert({
      where: { userId_periodStart: { userId, periodStart } },
      update: { tokensUsed: { increment: tokens } },
      create: { userId, periodStart, requestsUsed: 0, tokensUsed: tokens },
      select: { requestsUsed: true, tokensUsed: true },
    });
  },

  /** Legacy combined increment, kept for administrative adjustments. */
  async consume(userId: string, periodStart: Date, tokens: number) {
    return prisma.aiQuotaPeriod.upsert({
      where: { userId_periodStart: { userId, periodStart } },
      update: { requestsUsed: { increment: 1 }, tokensUsed: { increment: tokens } },
      create: { userId, periodStart, requestsUsed: 1, tokensUsed: tokens },
      select: { requestsUsed: true, tokensUsed: true },
    });
  },

  /** Refunds a reserved request slot when the request produced no output. */
  async refundRequest(userId: string, periodStart: Date) {
    const existing = await prisma.aiQuotaPeriod.findUnique({
      where: { userId_periodStart: { userId, periodStart } },
      select: { id: true, requestsUsed: true },
    });
    if (!existing || existing.requestsUsed <= 0) return;
    await prisma.aiQuotaPeriod.update({
      where: { id: existing.id },
      data: { requestsUsed: { decrement: 1 } },
    });
  },

  recordUsage(data: {
    userId: string;
    kind: string;
    provider: string;
    model: string;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    latencyMs: number | null;
    success: boolean;
  }) {
    return prisma.aiUsage.create({
      data: {
        userId: data.userId,
        kind: data.kind as never,
        provider: data.provider,
        model: data.model,
        promptTokens: data.promptTokens,
        completionTokens: data.completionTokens,
        totalTokens: data.totalTokens,
        latencyMs: data.latencyMs,
        success: data.success,
      },
      select: { id: true },
    });
  },

  listUsage(userId: string, query: PaginationQuery): Promise<Paginated<AiUsageRecord>> {
    return (async () => {
      const { page, pageSize, skip, take } = getPagination(query);
      const [rows, total] = await Promise.all([
        prisma.aiUsage.findMany({ where: { userId }, skip, take, orderBy: { createdAt: "desc" } }),
        prisma.aiUsage.count({ where: { userId } }),
      ]);
      return paginatedResult(rows.map(mapUsage), total, page, pageSize);
    })();
  },

  createFeedback(data: {
    userId: string;
    usageId: string | null;
    rating: number;
    comment: string | null;
  }) {
    return prisma.aiFeedback.create({
      data: {
        userId: data.userId,
        usageId: data.usageId,
        rating: data.rating,
        comment: data.comment,
      },
      select: { id: true, createdAt: true },
    });
  },

  async monthlyTotals(userId: string, periodStart: Date) {
    const aggregate = await prisma.aiUsage.aggregate({
      where: { userId, createdAt: { gte: periodStart }, success: true },
      _sum: { totalTokens: true },
      _count: true,
    });
    return { requests: aggregate._count, tokens: aggregate._sum.totalTokens ?? 0 };
  },
};

export type AiUsageRow = Prisma.AiUsageGetPayload<Record<string, never>>;
