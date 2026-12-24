import type { ContributionKind, Prisma } from "@prisma/client";
import type { z } from "@/server/core/validation";
import { prisma } from "@/server/database/prisma";
import { badRequest, conflict, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import type { PaginationQuery } from "@/types/api.types";
import {
  getWorkspaceContext,
  MEMBER_USER_SELECT,
  recordActivity,
  requireCapability,
} from "./collaboration.core";
import { queueCollaborationEvent } from "./collaboration.events";
import type { createContributionSchema } from "./collaboration-attribution.schemas";

/**
 * Idempotent ledger write, called INSIDE the originating transaction.
 * `sourceKey` makes event-derived rows safe to replay.
 */
export async function recordContribution(
  tx: Prisma.TransactionClient,
  input: {
    workspaceId: string;
    userId: string;
    kind: ContributionKind;
    chapterId?: string | null;
    chapterRevisionId?: string | null;
    articleRevisionId?: string | null;
    mergeRequestId?: string | null;
    assignmentId?: string | null;
    wordCount?: number;
    note?: string | null;
    recordedById?: string | null;
    sourceKey?: string | null;
  },
): Promise<void> {
  const data = {
    workspaceId: input.workspaceId,
    userId: input.userId,
    kind: input.kind,
    chapterId: input.chapterId ?? null,
    chapterRevisionId: input.chapterRevisionId ?? null,
    articleRevisionId: input.articleRevisionId ?? null,
    mergeRequestId: input.mergeRequestId ?? null,
    assignmentId: input.assignmentId ?? null,
    wordCount: input.wordCount ?? 0,
    note: input.note ?? null,
    recordedById: input.recordedById ?? null,
    sourceKey: input.sourceKey ?? null,
  };
  if (input.sourceKey) {
    await tx.contributionRecord.upsert({
      where: { sourceKey: input.sourceKey },
      create: data,
      update: {},
    });
    return;
  }
  await tx.contributionRecord.create({ data });
}

const CONTRIBUTION_INCLUDE = {
  user: { select: MEMBER_USER_SELECT },
  recordedBy: { select: MEMBER_USER_SELECT },
  chapter: { select: { id: true, title: true } },
  mergeRequest: { select: { id: true, number: true } },
} satisfies Prisma.ContributionRecordInclude;

type ContributionRow = Prisma.ContributionRecordGetPayload<{
  include: typeof CONTRIBUTION_INCLUDE;
}>;

function mapContribution(row: ContributionRow) {
  return {
    id: row.id,
    user: row.user,
    kind: row.kind,
    chapter: row.chapter,
    mergeRequest: row.mergeRequest,
    wordCount: row.wordCount,
    note: row.note,
    isAuto: row.sourceKey !== null,
    recordedBy: row.recordedBy,
    voidedAt: row.voidedAt?.toISOString() ?? null,
    voidReason: row.voidReason,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listContributions(
  workspaceId: string,
  userId: string,
  query: PaginationQuery & { userId?: string; kind?: string; includeVoided?: boolean },
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "content.read");
  const { page, pageSize, skip, take } = getPagination(query);

  const where: Prisma.ContributionRecordWhereInput = {
    workspaceId,
    ...(query.userId ? { userId: query.userId } : {}),
    ...(query.kind ? { kind: query.kind as ContributionKind } : {}),
    ...(query.includeVoided ? {} : { voidedAt: null }),
  };

  const [rows, total] = await Promise.all([
    prisma.contributionRecord.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: "desc" },
      include: CONTRIBUTION_INCLUDE,
    }),
    prisma.contributionRecord.count({ where }),
  ]);
  return paginatedResult(rows.map(mapContribution), total, page, pageSize);
}

/** Per-contributor aggregates — the basis for credit decisions. */
export async function getContributionSummary(workspaceId: string, userId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "content.read");

  const grouped = await prisma.contributionRecord.groupBy({
    by: ["userId", "kind"],
    where: { workspaceId, voidedAt: null },
    _count: { _all: true },
    _sum: { wordCount: true },
  });

  const userIds = [...new Set(grouped.map((row) => row.userId))];
  const users = userIds.length
    ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: MEMBER_USER_SELECT })
    : [];
  const userMap = new Map(users.map((user) => [user.id, user]));

  const byUser = new Map<
    string,
    {
      user: (typeof users)[number] | null;
      total: number;
      words: number;
      kinds: Record<string, number>;
    }
  >();

  for (const row of grouped) {
    const entry = byUser.get(row.userId) ?? {
      user: userMap.get(row.userId) ?? null,
      total: 0,
      words: 0,
      kinds: {},
    };
    entry.total += row._count._all;
    entry.words += row._sum.wordCount ?? 0;
    entry.kinds[row.kind] = (entry.kinds[row.kind] ?? 0) + row._count._all;
    byUser.set(row.userId, entry);
  }

  return {
    contributors: [...byUser.entries()]
      .map(([id, entry]) => ({ userId: id, ...entry }))
      .sort((a, b) => b.total - a.total),
  };
}

export async function createManualContribution(
  workspaceId: string,
  actorId: string,
  input: z.infer<typeof createContributionSchema>,
) {
  const ctx = await getWorkspaceContext(workspaceId, actorId);
  requireCapability(ctx, "contribution.record");

  const member = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: input.userId } },
    select: { status: true },
  });
  if (!member) throw badRequest("Contributions can only be recorded for workspace members");

  if (input.chapterId) {
    const chapter = await prisma.chapter.findFirst({
      where: { id: input.chapterId, bookId: ctx.workspace.bookId ?? "" },
      select: { id: true },
    });
    if (!chapter) throw notFound("Chapter not found");
  }

  return prisma.$transaction(async (tx) => {
    await recordContribution(tx, {
      workspaceId,
      userId: input.userId,
      kind: input.kind,
      chapterId: input.chapterId ?? null,
      wordCount: input.wordCount,
      note: input.note ?? null,
      recordedById: actorId,
    });
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId,
      type: "contribution.recorded",
      entityType: "user",
      entityId: input.userId,
      payload: { kind: input.kind, wordCount: input.wordCount },
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: "contribution.recorded",
      workspaceId,
      actorId,
      targets: [input.userId],
      data: { kind: input.kind },
    });
    return { recorded: true as const };
  });
}

/** Void, never delete — the ledger stays auditable (PRD rule 14). */
export async function voidContribution(
  workspaceId: string,
  actorId: string,
  recordId: string,
  reason: string,
) {
  const ctx = await getWorkspaceContext(workspaceId, actorId);
  requireCapability(ctx, "contribution.record");

  const row = await prisma.contributionRecord.findFirst({ where: { id: recordId, workspaceId } });
  if (!row) throw notFound("Contribution not found");
  if (row.voidedAt) throw conflict("This contribution is already voided");

  await prisma.$transaction(async (tx) => {
    await tx.contributionRecord.update({
      where: { id: recordId },
      data: { voidedAt: new Date(), voidedById: actorId, voidReason: reason },
    });
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId,
      type: "contribution.voided",
      entityType: "contribution",
      entityId: recordId,
      payload: { reason },
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: "contribution.voided",
      workspaceId,
      actorId,
      targets: [row.userId],
      data: { reason },
    });
  });
  return { id: recordId, voided: true as const };
}

export function assertCreditManager(capabilities: Set<string>): void {
  if (!capabilities.has("credit.manage") && !capabilities.has("workspace.settings")) {
    throw forbidden("You cannot manage contributor credits in this workspace");
  }
}
