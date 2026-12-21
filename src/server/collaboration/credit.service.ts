import type { CreditKind, Prisma } from "@prisma/client";
import type { z } from "@/server/core/validation";
import { prisma } from "@/server/database/prisma";
import { badRequest, conflict, notFound } from "@/server/core/errors";
import {
  getWorkspaceContext,
  MEMBER_USER_SELECT,
  recordActivity,
  requireCapability,
} from "./collaboration.core";
import { queueCollaborationEvent } from "./collaboration.events";
import { assertCreditManager } from "./contribution.service";
import { workspaceSettingsSchema } from "./collaboration.schemas";
import type { createCreditSchema, updateCreditSchema } from "./collaboration-attribution.schemas";

const CREDIT_INCLUDE = {
  user: { select: MEMBER_USER_SELECT },
  chapter: { select: { id: true, title: true } },
} satisfies Prisma.ContributorCreditInclude;

type CreditRow = Prisma.ContributorCreditGetPayload<{ include: typeof CREDIT_INCLUDE }>;

function mapCredit(row: CreditRow) {
  return {
    id: row.id,
    user: row.user,
    displayName: row.displayName ?? row.user?.name ?? row.user?.username ?? null,
    kind: row.kind,
    chapter: row.chapter,
    orderIndex: row.orderIndex,
    note: row.note,
    withdrawnAt: row.withdrawnAt?.toISOString() ?? null,
    isPublic: row.isPublic,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listCredits(workspaceId: string, userId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "content.read");
  const rows = await prisma.contributorCredit.findMany({
    where: { workspaceId },
    orderBy: [{ kind: "asc" }, { orderIndex: "asc" }],
    include: CREDIT_INCLUDE,
  });
  return {
    credits: rows.map(mapCredit),
    canManage: ctx.capabilities.has("credit.manage") || ctx.capabilities.has("workspace.settings"),
    settings: ctx.settings.attribution,
  };
}

async function assertScope(
  workspaceId: string,
  bookId: string | null,
  input: { userId?: string; chapterId?: string | null },
) {
  if (input.userId) {
    const member = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: input.userId } },
      select: { id: true },
    });
    if (!member) throw badRequest("Credits can only name workspace members");
  }
  if (input.chapterId) {
    if (!bookId) throw badRequest("Chapter credits are only available for books");
    const chapter = await prisma.chapter.findFirst({
      where: { id: input.chapterId, bookId },
      select: { id: true },
    });
    if (!chapter) throw notFound("Chapter not found");
  }
}

export async function createCredit(
  workspaceId: string,
  actorId: string,
  input: z.infer<typeof createCreditSchema>,
) {
  const ctx = await getWorkspaceContext(workspaceId, actorId);
  assertCreditManager(ctx.capabilities);
  await assertScope(workspaceId, ctx.workspace.bookId, input);

  const duplicate = await prisma.contributorCredit.findFirst({
    where: {
      workspaceId,
      kind: input.kind,
      userId: input.userId ?? null,
      displayName: input.userId ? null : (input.displayName ?? null),
      chapterId: input.chapterId ?? null,
    },
    select: { id: true },
  });
  if (duplicate) throw conflict("This credit already exists");

  return prisma.$transaction(async (tx) => {
    const row = await tx.contributorCredit.create({
      data: {
        workspaceId,
        userId: input.userId ?? null,
        displayName: input.displayName ?? null,
        kind: input.kind,
        chapterId: input.chapterId ?? null,
        orderIndex: input.orderIndex,
        note: input.note ?? null,
        isPublic: input.isPublic,
        createdById: actorId,
      },
      include: CREDIT_INCLUDE,
    });
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId,
      type: "credit.added",
      entityType: "credit",
      entityId: row.id,
      payload: { kind: row.kind, userId: row.userId, displayName: row.displayName },
    });
    if (row.userId) {
      await queueCollaborationEvent(tx, activity.id, {
        event: "credit.added",
        workspaceId,
        actorId,
        targets: [row.userId],
        data: { kind: row.kind },
      });
    }
    return mapCredit(row);
  });
}

export async function updateCredit(
  workspaceId: string,
  actorId: string,
  creditId: string,
  input: z.infer<typeof updateCreditSchema>,
) {
  const ctx = await getWorkspaceContext(workspaceId, actorId);
  assertCreditManager(ctx.capabilities);
  const existing = await prisma.contributorCredit.findFirst({
    where: { id: creditId, workspaceId },
  });
  if (!existing) throw notFound("Credit not found");

  const row = await prisma.$transaction(async (tx) => {
    const updated = await tx.contributorCredit.update({
      where: { id: creditId },
      data: {
        ...(input.kind !== undefined ? { kind: input.kind } : {}),
        ...(input.orderIndex !== undefined ? { orderIndex: input.orderIndex } : {}),
        ...(input.note !== undefined ? { note: input.note } : {}),
        ...(input.isPublic !== undefined ? { isPublic: input.isPublic } : {}),
      },
      include: CREDIT_INCLUDE,
    });
    await recordActivity(tx, {
      workspaceId,
      actorId,
      type: "credit.updated",
      entityType: "credit",
      entityId: creditId,
      payload: { kind: updated.kind },
    });
    return updated;
  });
  return mapCredit(row);
}

export async function deleteCredit(workspaceId: string, actorId: string, creditId: string) {
  const ctx = await getWorkspaceContext(workspaceId, actorId);
  assertCreditManager(ctx.capabilities);
  const existing = await prisma.contributorCredit.findFirst({
    where: { id: creditId, workspaceId },
  });
  if (!existing) throw notFound("Credit not found");

  await prisma.$transaction(async (tx) => {
    await tx.contributorCredit.delete({ where: { id: creditId } });
    await recordActivity(tx, {
      workspaceId,
      actorId,
      type: "credit.removed",
      entityType: "credit",
      entityId: creditId,
      payload: { kind: existing.kind },
    });
  });
  return { id: creditId, deleted: true as const };
}

/**
 * Suggests credits from the recorded ledger. Additive only: existing credit
 * decisions are never overwritten, and authorship of the published work is
 * never changed (PRD §12.2).
 */
export async function suggestCredits(workspaceId: string, actorId: string) {
  const ctx = await getWorkspaceContext(workspaceId, actorId);
  assertCreditManager(ctx.capabilities);

  const grouped = await prisma.contributionRecord.groupBy({
    by: ["userId", "kind"],
    where: { workspaceId, voidedAt: null },
    _count: { _all: true },
  });

  const plan = new Map<string, CreditKind>();
  // The project owner is always the primary author suggestion.
  plan.set(ctx.workspace.ownerId, "PRIMARY_AUTHOR");

  for (const row of grouped) {
    if (row.userId === ctx.workspace.ownerId) continue;
    const current = plan.get(row.userId);
    if (row.kind === "WRITING" || row.kind === "CHAPTER_CREATED" || row.kind === "TRANSLATION") {
      plan.set(row.userId, "CO_AUTHOR");
    } else if ((row.kind === "EDITING" || row.kind === "REVIEW") && current !== "CO_AUTHOR") {
      plan.set(row.userId, "EDITOR");
    } else if ((row.kind === "RESEARCH" || row.kind === "REFERENCES") && !current) {
      plan.set(row.userId, "RESEARCHER");
    } else if (!current) {
      plan.set(row.userId, "CONTRIBUTOR");
    }
  }

  const existing = await prisma.contributorCredit.findMany({
    where: { workspaceId, chapterId: null },
    select: { userId: true, kind: true },
  });
  const existingKeys = new Set(existing.map((row) => `${row.userId}:${row.kind}`));

  let created = 0;
  await prisma.$transaction(async (tx) => {
    let order = 0;
    for (const [userId, kind] of plan) {
      order += 1;
      if (existingKeys.has(`${userId}:${kind}`)) continue;
      await tx.contributorCredit.create({
        data: { workspaceId, userId, kind, orderIndex: order, createdById: actorId },
      });
      created += 1;
    }
    if (created > 0) {
      await recordActivity(tx, {
        workspaceId,
        actorId,
        type: "credit.suggested",
        entityType: "workspace",
        entityId: workspaceId,
        payload: { created },
      });
    }
  });

  return { created };
}

/** Public, unauthenticated credits for the published work page (PRD §12.1). */
export async function listPublicCredits(targetType: "BOOK" | "ARTICLE", targetId: string) {
  const workspace = await prisma.collaborationWorkspace.findFirst({
    where: targetType === "BOOK" ? { bookId: targetId } : { articleId: targetId },
    select: { id: true, archivedAt: true, settings: true },
  });
  if (!workspace || workspace.archivedAt) return { credits: [] };

  const settings = workspaceSettingsSchema.parse(workspace.settings ?? {});
  const kinds: CreditKind[] = ["PRIMARY_AUTHOR", "CO_AUTHOR", "CONTRIBUTOR"];
  if (settings.attribution.showEditors) kinds.push("EDITOR");
  if (settings.attribution.showResearchers) kinds.push("RESEARCHER");
  if (settings.attribution.showAcknowledgements) kinds.push("ACKNOWLEDGEMENT");

  const rows = await prisma.contributorCredit.findMany({
    where: { workspaceId: workspace.id, isPublic: true, withdrawnAt: null, kind: { in: kinds } },
    orderBy: [{ kind: "asc" }, { orderIndex: "asc" }],
    include: CREDIT_INCLUDE,
    take: 100,
  });

  return {
    credits: rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      displayName: row.displayName ?? row.user?.name ?? row.user?.username ?? "",
      username: row.user?.username ?? null,
      avatarUrl: row.user?.avatarUrl ?? null,
      chapterTitle: row.chapter?.title ?? null,
      note: row.note,
    })),
  };
}
