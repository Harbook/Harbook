import { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { badRequest, notFound } from "@/server/core/errors";
import { createNotification } from "@/server/notifications/notification.service";
import { createLogger } from "@/server/core/logger";
import { sendEmail, renderAuthEmail } from "@/server/notifications/email.service";
import { absoluteUrl } from "@/lib/utils";
import type { DmcaStatus, TargetType } from "@prisma/client";

const logger = createLogger("moderation:takedown");

export interface ResolveTakedownInput {
  caseId: string;
  status: DmcaStatus;
  handledById: string;
  adminNotes?: string | null;
}

export interface FileCounterNoticeInput {
  caseId: string;
  counterNoticeText: string;
  signature: string;
}

/**
 * Resolves a DMCA case:
 * - RESOLVED  → unpublishes the target and notifies the uploader.
 * - REJECTED  → leaves the content live and notifies the claimant.
 * - COUNTER_NOTICE → marks the case as counter-noticed; content stays live.
 */
export async function resolveDmcaCase(input: ResolveTakedownInput): Promise<void> {
  const existing = await prisma.dmcaCase.findUnique({ where: { id: input.caseId } });
  if (!existing) throw notFound("DMCA case not found");

  const terminal = ["RESOLVED", "REJECTED"].includes(input.status);
  const resolvedAt = terminal ? new Date() : null;

  await prisma.$transaction(async (tx) => {
    await tx.dmcaCase.update({
      where: { id: input.caseId },
      data: {
        status: input.status,
        adminNotes: input.adminNotes ?? null,
        handledById: input.handledById,
        resolvedAt,
      },
    });

    if (input.status === "RESOLVED") {
      await unpublishTarget(tx, existing.targetType, existing.targetId);
    }

    await tx.auditLog.create({
      data: {
        actorId: input.handledById,
        action: `dmca.${input.status.toLowerCase()}`,
        targetType: "DMCA_CASE",
        targetId: input.caseId,
        metadata: {
          claimantEmail: existing.claimantEmail,
          targetType: existing.targetType,
          targetId: existing.targetId,
          notes: input.adminNotes ?? null,
        } as Prisma.InputJsonValue,
      },
    });
  });

  if (input.status === "RESOLVED") {
    await notifyTargetAuthor(
      existing.targetType,
      existing.targetId,
      "Your content was removed following a DMCA claim.",
      input.adminNotes ?? null,
    );
    await emailClaimant(
      existing.claimantEmail,
      "DMCA claim accepted",
      "Your copyright claim was accepted and the content has been removed.",
    );
  } else if (input.status === "REJECTED") {
    await emailClaimant(
      existing.claimantEmail,
      "DMCA claim rejected",
      "Your copyright claim was reviewed and rejected. The content remains live.",
    );
  }

  logger.info(
    { caseId: input.caseId, status: input.status, handler: input.handledById },
    "DMCA case resolved",
  );
}

async function unpublishTarget(
  tx: Prisma.TransactionClient,
  targetType: TargetType,
  targetId: string,
): Promise<void> {
  if (targetType === "ARTICLE") {
    await tx.article.update({ where: { id: targetId }, data: { status: "UNPUBLISHED" } });
  } else if (targetType === "BOOK") {
    await tx.book.update({ where: { id: targetId }, data: { status: "UNPUBLISHED" } });
  } else if (targetType === "CHAPTER") {
    await tx.chapter.update({ where: { id: targetId }, data: { status: "UNPUBLISHED" } });
  } else if (targetType === "POST") {
    await tx.post.update({ where: { id: targetId }, data: { deletedAt: new Date() } });
    await tx.feedItem.deleteMany({ where: { postId: targetId } });
  } else if (targetType === "COMMENT") {
    await tx.comment.update({
      where: { id: targetId },
      data: { status: "DELETED", deletedAt: new Date() },
    });
  } else if (targetType === "PRODUCT") {
    await tx.product.update({ where: { id: targetId }, data: { status: "PAUSED" } });
  } else if (targetType === "DRAFT") {
    await tx.draft.update({ where: { id: targetId }, data: { deletedAt: new Date() } });
  } else if (targetType === "WORKSPACE") {
    await tx.collaborationWorkspace.update({
      where: { id: targetId },
      data: { archivedAt: new Date() },
    });
  } else if (targetType === "WORKSPACE_CHAPTER") {
    await tx.chapter.update({ where: { id: targetId }, data: { status: "UNPUBLISHED" } });
  } else if (targetType === "MERGE_REQUEST") {
    // Never touches a merged request: the live content is the Book/Article.
    await tx.mergeRequest.updateMany({
      where: { id: targetId, status: { not: "MERGED" } },
      data: { status: "CLOSED", closedAt: new Date() },
    });
  } else if (targetType === "USER") {
    // DMCA targeting a user profile is unusual — suspend rather than delete.
    await tx.user.update({ where: { id: targetId }, data: { status: "SUSPENDED" } });
  }
}

async function notifyTargetAuthor(
  targetType: TargetType,
  targetId: string,
  title: string,
  body: string | null,
): Promise<void> {
  const userId = await resolveAuthorId(targetType, targetId);
  if (!userId) return;
  await createNotification({
    userId,
    type: "system",
    title,
    body,
    data: { kind: "dmca", targetType, targetId },
  });
}

async function resolveAuthorId(targetType: TargetType, targetId: string): Promise<string | null> {
  if (targetType === "USER") return targetId;
  if (targetType === "ARTICLE") {
    const row = await prisma.article.findUnique({
      where: { id: targetId },
      select: { authorId: true },
    });
    return row?.authorId ?? null;
  }
  if (targetType === "BOOK") {
    const row = await prisma.book.findUnique({
      where: { id: targetId },
      select: { authorId: true },
    });
    return row?.authorId ?? null;
  }
  if (targetType === "CHAPTER") {
    const row = await prisma.chapter.findUnique({
      where: { id: targetId },
      select: { book: { select: { authorId: true } } },
    });
    return row?.book.authorId ?? null;
  }
  if (targetType === "POST") {
    const row = await prisma.post.findUnique({
      where: { id: targetId },
      select: { authorId: true },
    });
    return row?.authorId ?? null;
  }
  if (targetType === "COMMENT") {
    const row = await prisma.comment.findUnique({
      where: { id: targetId },
      select: { authorId: true },
    });
    return row?.authorId ?? null;
  }
  if (targetType === "PRODUCT") {
    const row = await prisma.product.findUnique({
      where: { id: targetId },
      select: { sellerId: true },
    });
    return row?.sellerId ?? null;
  }
  if (targetType === "WORKSPACE") {
    const row = await prisma.collaborationWorkspace.findUnique({
      where: { id: targetId },
      select: { ownerId: true },
    });
    return row?.ownerId ?? null;
  }
  if (targetType === "WORKSPACE_CHAPTER") {
    const row = await prisma.chapter.findUnique({
      where: { id: targetId },
      select: { book: { select: { authorId: true } } },
    });
    return row?.book.authorId ?? null;
  }
  if (targetType === "MERGE_REQUEST") {
    const row = await prisma.mergeRequest.findUnique({
      where: { id: targetId },
      select: { authorId: true },
    });
    return row?.authorId ?? null;
  }

  return null;
}

async function emailClaimant(email: string, subject: string, body: string): Promise<void> {
  const { html, text } = renderAuthEmail({
    title: subject,
    body,
    actionUrl: absoluteUrl("/dmca"),
    actionLabel: "View DMCA portal",
  });
  await sendEmail({ to: email, subject, html, text }).catch((error) =>
    logger.warn({ err: error, email }, "DMCA claimant email failed"),
  );
}

/**
 * Records a counter-notice filed by the uploader. The case moves to
 * COUNTER_NOTICE; the claimant receives a copy via email so the legal
 * 10–14 business day window can run.
 */
export async function fileCounterNotice(input: FileCounterNoticeInput): Promise<void> {
  const existing = await prisma.dmcaCase.findUnique({ where: { id: input.caseId } });
  if (!existing) throw notFound("DMCA case not found");
  if (!["RECEIVED", "UNDER_REVIEW", "RESOLVED"].includes(existing.status)) {
    throw badRequest("This case cannot accept a counter-notice in its current state.");
  }

  await prisma.dmcaCase.update({
    where: { id: input.caseId },
    data: {
      status: "COUNTER_NOTICE",
      adminNotes: existing.adminNotes
        ? `${existing.adminNotes}\n\nCounter-notice: ${input.counterNoticeText}`
        : `Counter-notice: ${input.counterNoticeText}`,
      updatedAt: new Date(),
    },
  });

  await emailClaimant(
    existing.claimantEmail,
    "Counter-notice filed on your DMCA claim",
    `A counter-notice has been filed in response to your claim:\n\n${input.counterNoticeText}`,
  );

  logger.info({ caseId: input.caseId }, "Counter-notice filed");
}

/** Convenience helper for the admin API: reopens a case for further review. */
export async function reopenDmcaCase(caseId: string, adminId: string): Promise<void> {
  const existing = await prisma.dmcaCase.findUnique({ where: { id: caseId } });
  if (!existing) throw notFound("DMCA case not found");

  await prisma.dmcaCase.update({
    where: { id: caseId },
    data: { status: "UNDER_REVIEW", handledById: adminId, resolvedAt: null },
  });
}
