import type { Prisma } from "@prisma/client";
import type { z } from "@/server/core/validation";
import { prisma } from "@/server/database/prisma";
import { badRequest, conflict, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { createLogger } from "@/server/core/logger";
import { MAX_BPS } from "@/config/constants";
import type { OutboxHandler } from "@/server/jobs/outbox.service";
import type { PaginationQuery } from "@/types/api.types";
import {
  getWorkspaceContext,
  MEMBER_USER_SELECT,
  recordActivity,
  requireCapability,
} from "./collaboration.core";
import { queueCollaborationEvent } from "./collaboration.events";
import type { upsertRevenueRuleSchema } from "./collaboration-revenue.schemas";

const logger = createLogger("collaboration:revenue");

export const REVENUE_TOPIC = "collaboration.revenue.distribute";

interface WorkspaceContent {
  workspaceId: string;
  sellerId: string;
  currencyCode: string;
  archived: boolean;
}

/** Resolves the merchant of record (the content author) for a workspace. */
async function resolveContent(workspaceId: string): Promise<WorkspaceContent | null> {
  const workspace = await prisma.collaborationWorkspace.findUnique({
    where: { id: workspaceId },
    select: {
      id: true,
      archivedAt: true,
      book: { select: { authorId: true, currencyCode: true } },
      article: { select: { authorId: true, currencyCode: true } },
    },
  });
  if (!workspace) return null;
  const content = workspace.book ?? workspace.article;
  if (!content) return null;
  return {
    workspaceId: workspace.id,
    sellerId: content.authorId,
    currencyCode: content.currencyCode,
    archived: workspace.archivedAt !== null,
  };
}

async function resolveWorkspaceForOrder(order: {
  product: { bookId: string | null; articleId: string | null };
}): Promise<WorkspaceContent | null> {
  const { bookId, articleId } = order.product;
  if (!bookId && !articleId) return null;
  const workspace = await prisma.collaborationWorkspace.findFirst({
    where: bookId ? { bookId } : { articleId: articleId! },
    select: { id: true },
  });
  if (!workspace) return null;
  return resolveContent(workspace.id);
}

// ----------------------------- Rules -----------------------------

export async function listRevenueRules(workspaceId: string, userId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "content.read");
  const content = await resolveContent(workspaceId);
  if (!content) throw notFound("Workspace content not found");

  const rules = await prisma.revenueShareRule.findMany({
    where: { workspaceId },
    orderBy: { shareBps: "desc" },
    include: { user: { select: MEMBER_USER_SELECT } },
  });
  const seller = await prisma.user.findUnique({
    where: { id: content.sellerId },
    select: MEMBER_USER_SELECT,
  });

  const totalBps = rules.filter((r) => r.isActive).reduce((sum, r) => sum + r.shareBps, 0);
  return {
    sellerId: content.sellerId,
    seller,
    currencyCode: content.currencyCode,
    canManage: ctx.capabilities.has("revenue.manage"),
    totalBps,
    remainingBps: Math.max(0, MAX_BPS - totalBps),
    rules: rules.map((rule) => ({
      id: rule.id,
      user: rule.user,
      shareBps: rule.shareBps,
      isActive: rule.isActive,
      note: rule.note,
      createdAt: rule.createdAt.toISOString(),
    })),
  };
}

export async function upsertRevenueRule(
  workspaceId: string,
  actorId: string,
  input: z.infer<typeof upsertRevenueRuleSchema>,
) {
  const ctx = await getWorkspaceContext(workspaceId, actorId);
  requireCapability(ctx, "revenue.manage");
  const content = await resolveContent(workspaceId);
  if (!content) throw notFound("Workspace content not found");

  // The author is the merchant of record and keeps the remainder.
  if (input.userId === content.sellerId) {
    throw badRequest("The author keeps the remaining share; a rule for them is not needed");
  }
  const member = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: input.userId } },
    select: { status: true },
  });
  if (!member || member.status !== "ACTIVE") throw badRequest("Recipient must be an active member");

  const others = await prisma.revenueShareRule.aggregate({
    where: { workspaceId, isActive: true, NOT: { userId: input.userId } },
    _sum: { shareBps: true },
  });
  const projected = (others._sum.shareBps ?? 0) + (input.isActive ? input.shareBps : 0);
  if (projected > MAX_BPS) {
    throw badRequest("Total shares cannot exceed 100%", {
      field: "shareBps",
      availableBps: Math.max(0, MAX_BPS - (others._sum.shareBps ?? 0)),
    });
  }

  const rule = await prisma.$transaction(async (tx) => {
    const row = await tx.revenueShareRule.upsert({
      where: { workspaceId_userId: { workspaceId, userId: input.userId } },
      create: {
        workspaceId,
        userId: input.userId,
        shareBps: input.shareBps,
        isActive: input.isActive,
        note: input.note ?? null,
        createdById: actorId,
      },
      update: { shareBps: input.shareBps, isActive: input.isActive, note: input.note ?? null },
      include: { user: { select: MEMBER_USER_SELECT } },
    });
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId,
      type: "revenue.rule_updated",
      entityType: "revenue_rule",
      entityId: row.id,
      payload: { userId: input.userId, shareBps: input.shareBps, isActive: input.isActive },
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: "revenue.rule_updated",
      workspaceId,
      actorId,
      targets: [input.userId],
      data: { shareBps: input.shareBps },
    });
    return row;
  });

  return {
    id: rule.id,
    user: rule.user,
    shareBps: rule.shareBps,
    isActive: rule.isActive,
    note: rule.note,
    createdAt: rule.createdAt.toISOString(),
  };
}

export async function deleteRevenueRule(workspaceId: string, actorId: string, ruleId: string) {
  const ctx = await getWorkspaceContext(workspaceId, actorId);
  requireCapability(ctx, "revenue.manage");
  const rule = await prisma.revenueShareRule.findFirst({ where: { id: ruleId, workspaceId } });
  if (!rule) throw notFound("Revenue rule not found");

  // Settled distributions keep their own snapshot — history is never rewritten.
  await prisma.$transaction(async (tx) => {
    await tx.revenueShareRule.delete({ where: { id: ruleId } });
    await recordActivity(tx, {
      workspaceId,
      actorId,
      type: "revenue.rule_removed",
      entityType: "revenue_rule",
      entityId: ruleId,
      payload: { userId: rule.userId },
    });
  });
  return { id: ruleId, deleted: true as const };
}

// ----------------------------- Settlement -----------------------------

export interface DistributionOutcome {
  status: "DISTRIBUTED" | "SKIPPED" | "FAILED" | "PENDING";
  reason?: string;
  sharedCents?: number;
  recipients?: number;
}

/**
 * Settles one order's revenue shares.
 *
 * Preconditions (all verified, never assumed):
 *  - the order is PAID and never refunded,
 *  - the platform already RELEASED the funds (`release-<orderId>` ledger row),
 *  - the work has an active workspace with active rules,
 *  - the seller's available balance covers the whole split.
 *
 * Exactly-once: `orderId` is unique per distribution and every ledger entry
 * carries its own unique idempotency key.
 */
export async function distributeOrder(orderId: string): Promise<DistributionOutcome> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      number: true,
      status: true,
      refundAmountCents: true,
      sellerId: true,
      sellerNetCents: true,
      currencyCode: true,
      product: { select: { bookId: true, articleId: true } },
    },
  });
  if (!order) return { status: "SKIPPED", reason: "orderNotFound" };
  if (order.status !== "PAID" || order.refundAmountCents > 0) {
    return { status: "SKIPPED", reason: "notPayable" };
  }

  // The release entry is the authoritative proof the money is spendable.
  const released = await prisma.ledgerEntry.findUnique({
    where: { idempotencyKey: `release-${order.id}` },
    select: { id: true },
  });
  if (!released) return { status: "PENDING", reason: "notReleased" };

  const content = await resolveWorkspaceForOrder(order);
  if (!content || content.archived) return { status: "SKIPPED", reason: "noWorkspace" };
  if (content.sellerId !== order.sellerId) return { status: "SKIPPED", reason: "sellerMismatch" };

  const existing = await prisma.revenueShareDistribution.findUnique({
    where: { orderId: order.id },
    select: { id: true, status: true, sharedCents: true },
  });
  if (existing) {
    return { status: "DISTRIBUTED", sharedCents: existing.sharedCents, reason: "alreadySettled" };
  }

  const rules = await prisma.revenueShareRule.findMany({
    where: { workspaceId: content.workspaceId, isActive: true, NOT: { userId: order.sellerId } },
    include: { user: { select: MEMBER_USER_SELECT } },
  });
  if (rules.length === 0) return { status: "SKIPPED", reason: "noRules" };

  // Floor each share so rounding never over-distributes; the author keeps the rest.
  const lines = rules
    .map((rule) => ({
      userId: rule.userId,
      username: rule.user.username,
      shareBps: rule.shareBps,
      amountCents: Math.floor((order.sellerNetCents * rule.shareBps) / MAX_BPS),
    }))
    .filter((line) => line.amountCents > 0);

  const total = lines.reduce((sum, line) => sum + line.amountCents, 0);
  if (total <= 0) return { status: "SKIPPED", reason: "rounding" };
  if (total > order.sellerNetCents) return { status: "FAILED", reason: "shareExceedsNet" };

  const sellerWallet = await prisma.walletAccount.findUnique({
    where: { userId_currencyCode: { userId: order.sellerId, currencyCode: order.currencyCode } },
    select: { id: true, availableCents: true },
  });
  if (!sellerWallet) {
    logger.warn({ orderId, total }, "Revenue share skipped: no seller wallet");
    return { status: "FAILED", reason: "insufficientBalance" };
  }

  // CHANGE (money-safety): outstanding payout requests already reserve part of
  // the available balance. Distributing into reserved funds would leave the
  // seller unable to settle an approved payout.
  const reserved = await prisma.payout.aggregate({
    where: { walletId: sellerWallet.id, status: { in: ["REQUESTED", "APPROVED", "PROCESSING"] } },
    _sum: { amountCents: true },
  });
  const spendable = sellerWallet.availableCents - (reserved._sum.amountCents ?? 0);
  if (spendable < total) {
    logger.warn({ orderId, total, spendable }, "Revenue share skipped: spendable balance too low");
    return { status: "FAILED", reason: "insufficientBalance" };
  }

  try {
    await prisma.$transaction(async (tx) => {
      const wallet = await tx.walletAccount.findUnique({ where: { id: sellerWallet.id } });
      if (!wallet) throw conflict("Seller wallet changed");
      const reservedNow = await tx.payout.aggregate({
        where: { walletId: wallet.id, status: { in: ["REQUESTED", "APPROVED", "PROCESSING"] } },
        _sum: { amountCents: true },
      });
      if (wallet.availableCents - (reservedNow._sum.amountCents ?? 0) < total) {
        throw conflict("Seller spendable balance changed");
      }

      const distribution = await tx.revenueShareDistribution.create({
        data: {
          workspaceId: content.workspaceId,
          orderId: order.id,
          currencyCode: order.currencyCode,
          sellerId: order.sellerId,
          netCents: order.sellerNetCents,
          sharedCents: total,
          status: "DISTRIBUTED",
          distributedAt: new Date(),
        },
        select: { id: true },
      });

      let sellerBalance = wallet.availableCents;
      for (const line of lines) {
        const debitKey = `revshare-debit-${order.id}-${line.userId}`;
        const creditKey = `revshare-credit-${order.id}-${line.userId}`;

        const recipient = await tx.walletAccount.upsert({
          where: { userId_currencyCode: { userId: line.userId, currencyCode: order.currencyCode } },
          create: { userId: line.userId, currencyCode: order.currencyCode },
          update: {},
          select: { id: true, availableCents: true },
        });

        sellerBalance -= line.amountCents;
        await tx.ledgerEntry.create({
          data: {
            walletId: wallet.id,
            type: "ADJUSTMENT",
            amountCents: -line.amountCents,
            balanceAfterCents: sellerBalance,
            referenceType: "ORDER",
            referenceId: order.id,
            description: `Revenue share to @${line.username} (${order.number})`,
            idempotencyKey: debitKey,
          },
        });
        await tx.ledgerEntry.create({
          data: {
            walletId: recipient.id,
            type: "ADJUSTMENT",
            amountCents: line.amountCents,
            balanceAfterCents: recipient.availableCents + line.amountCents,
            referenceType: "ORDER",
            referenceId: order.id,
            description: `Revenue share from order ${order.number}`,
            idempotencyKey: creditKey,
          },
        });
        await tx.walletAccount.update({
          where: { id: recipient.id },
          data: {
            availableCents: { increment: line.amountCents },
            lifetimeEarnedCents: { increment: line.amountCents },
          },
        });
        await tx.revenueSharePayout.create({
          data: {
            distributionId: distribution.id,
            userId: line.userId,
            shareBps: line.shareBps,
            amountCents: line.amountCents,
            status: "PAID",
            debitKey,
            creditKey,
          },
        });
      }

      // Keep total lifetime earnings invariant: the share moves, it is not created.
      await tx.walletAccount.update({
        where: { id: wallet.id },
        data: {
          availableCents: { decrement: total },
          lifetimeEarnedCents: { decrement: total },
        },
      });

      const activity = await recordActivity(tx, {
        workspaceId: content.workspaceId,
        actorId: order.sellerId,
        type: "revenue.distributed",
        entityType: "order",
        entityId: order.id,
        payload: {
          orderNumber: order.number,
          sharedCents: total,
          currencyCode: order.currencyCode,
        },
      });
      await queueCollaborationEvent(tx, activity.id, {
        event: "revenue.distributed",
        workspaceId: content.workspaceId,
        actorId: order.sellerId,
        targets: [...lines.map((line) => line.userId), order.sellerId],
        data: { orderNumber: order.number, sharedCents: total, currencyCode: order.currencyCode },
      });
    });
  } catch (error) {
    // A concurrent worker already settled it — the unique keys did their job.
    const settled = await prisma.revenueShareDistribution.findUnique({
      where: { orderId: order.id },
      select: { sharedCents: true },
    });
    if (settled)
      return { status: "DISTRIBUTED", sharedCents: settled.sharedCents, reason: "alreadySettled" };
    throw error;
  }

  logger.info({ orderId, total, recipients: lines.length }, "Revenue shares distributed");
  return { status: "DISTRIBUTED", sharedCents: total, recipients: lines.length };
}

/** Outbox consumer — expected skips resolve quietly, real errors retry. */
export const revenueShareHandler: OutboxHandler<{ orderId: string }> = async ({ payload }) => {
  const outcome = await distributeOrder(payload.orderId);
  logger.debug({ orderId: payload.orderId, outcome }, "Revenue share event processed");
};

/** Owner-triggered catch-up for released sales that were never settled. */
export async function distributeWorkspaceOrders(
  workspaceId: string,
  actorId: string,
  limit: number,
) {
  const ctx = await getWorkspaceContext(workspaceId, actorId);
  requireCapability(ctx, "revenue.manage");
  const content = await resolveContent(workspaceId);
  if (!content) throw notFound("Workspace content not found");

  const productFilter = ctx.workspace.bookId
    ? { product: { bookId: ctx.workspace.bookId } }
    : { product: { articleId: ctx.workspace.articleId! } };

  const orders = await prisma.order.findMany({
    where: {
      ...productFilter,
      status: "PAID",
      refundAmountCents: 0,
      revenueShareDistribution: { is: null },
    },
    select: { id: true },
    orderBy: { paidAt: "asc" },
    take: limit,
  });

  const results: Array<{ orderId: string } & DistributionOutcome> = [];
  for (const order of orders) {
    try {
      results.push({ orderId: order.id, ...(await distributeOrder(order.id)) });
    } catch (error) {
      logger.warn({ err: error, orderId: order.id }, "Revenue distribution failed");
      results.push({ orderId: order.id, status: "FAILED", reason: "error" });
    }
  }

  return {
    scanned: orders.length,
    distributed: results.filter((r) => r.status === "DISTRIBUTED").length,
    pending: results.filter((r) => r.status === "PENDING").length,
    failed: results.filter((r) => r.status === "FAILED").length,
    results,
  };
}

// ----------------------------- Reads -----------------------------

const DISTRIBUTION_INCLUDE = {
  order: { select: { id: true, number: true, createdAt: true } },
  payouts: { include: { user: { select: MEMBER_USER_SELECT } } },
} satisfies Prisma.RevenueShareDistributionInclude;

type DistributionRow = Prisma.RevenueShareDistributionGetPayload<{
  include: typeof DISTRIBUTION_INCLUDE;
}>;

function mapDistribution(row: DistributionRow) {
  return {
    id: row.id,
    orderId: row.orderId,
    orderNumber: row.order.number,
    currencyCode: row.currencyCode,
    netCents: row.netCents,
    sharedCents: row.sharedCents,
    status: row.status,
    failureReason: row.failureReason,
    distributedAt: row.distributedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    payouts: row.payouts.map((payout) => ({
      id: payout.id,
      user: payout.user,
      shareBps: payout.shareBps,
      amountCents: payout.amountCents,
      status: payout.status,
    })),
  };
}

export async function listDistributions(
  workspaceId: string,
  userId: string,
  query: PaginationQuery & { status?: string },
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  // Money per order is manager-only. Contributors still see their own share
  // as ADJUSTMENT entries in their wallet ledger.
  requireCapability(ctx, "revenue.manage");
  const { page, pageSize, skip, take } = getPagination(query);

  const where: Prisma.RevenueShareDistributionWhereInput = {
    workspaceId,
    ...(query.status ? { status: query.status as never } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.revenueShareDistribution.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: "desc" },
      include: DISTRIBUTION_INCLUDE,
    }),
    prisma.revenueShareDistribution.count({ where }),
  ]);
  return paginatedResult(rows.map(mapDistribution), total, page, pageSize);
}

/** Platform-wide oversight for finance admins. */
export async function listAllDistributions(query: PaginationQuery & { status?: string }) {
  const { page, pageSize, skip, take } = getPagination(query);
  const where: Prisma.RevenueShareDistributionWhereInput = query.status
    ? { status: query.status as never }
    : {};
  const [rows, total] = await Promise.all([
    prisma.revenueShareDistribution.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: "desc" },
      include: DISTRIBUTION_INCLUDE,
    }),
    prisma.revenueShareDistribution.count({ where }),
  ]);
  return paginatedResult(rows.map(mapDistribution), total, page, pageSize);
}

/** Guard used by the admin route so the permission lives next to the data. */
export function assertFinanceAdmin(permissions: string[]): void {
  if (!permissions.includes("*") && !permissions.includes("admin:finance")) {
    throw forbidden("Finance admin access required");
  }
}
