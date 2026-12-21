import { prisma } from "@/server/database/prisma";
import { badRequest, notFound } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import { sendEmail, renderAuthEmail } from "@/server/notifications/email.service";
import { absoluteUrl } from "@/lib/utils";
import type { DmcaStatus, TargetType } from "@prisma/client";

const logger = createLogger("moderation:dmca");

export interface CreateDmcaCaseInput {
  claimantName: string;
  claimantEmail: string;
  claimantPhone?: string | null;
  originalWorkUrl: string;
  targetType: TargetType;
  targetId: string;
  description: string;
  signature: string;
  goodFaith: boolean;
  accurate: boolean;
}

export async function createDmcaCase(input: CreateDmcaCaseInput): Promise<{ id: string }> {
  // Prevent duplicate open claims on the same target.
  const existing = await prisma.dmcaCase.findFirst({
    where: {
      targetType: input.targetType,
      targetId: input.targetId,
      status: { in: ["RECEIVED", "UNDER_REVIEW"] },
    },
    select: { id: true },
  });
  if (existing) {
    throw badRequest("An open DMCA case already exists for this content.");
  }

  const record = await prisma.dmcaCase.create({
    data: {
      claimantName: input.claimantName,
      claimantEmail: input.claimantEmail.toLowerCase(),
      claimantPhone: input.claimantPhone ?? null,
      originalWorkUrl: input.originalWorkUrl,
      targetType: input.targetType,
      targetId: input.targetId,
      description: input.description,
      signature: input.signature,
      goodFaith: input.goodFaith,
      accurate: input.accurate,
      status: "RECEIVED",
    },
  });

  // Acknowledge receipt to the claimant.
  const { html, text } = renderAuthEmail({
    title: "DMCA claim received",
    body: `We have received your copyright claim regarding ${input.targetType} ${input.targetId.slice(0, 8)}. Our team will review it promptly. Your reference number is ${record.id}.`,
    actionUrl: absoluteUrl("/dmca"),
    actionLabel: "View DMCA portal",
  });

  await sendEmail({
    to: input.claimantEmail,
    subject: "DMCA claim received — Harbook",
    html,
    text,
  }).catch((error) => logger.warn({ err: error }, "DMCA acknowledgement email failed"));

  logger.info(
    { caseId: record.id, targetType: input.targetType, targetId: input.targetId },
    "DMCA case created",
  );
  return { id: record.id };
}

export async function resolveDmcaCase(
  caseId: string,
  status: DmcaStatus,
  handledById: string,
  adminNotes?: string | null,
  takeDown?: boolean,
): Promise<void> {
  const existing = await prisma.dmcaCase.findUnique({ where: { id: caseId } });
  if (!existing) throw notFound("DMCA case not found");

  const terminal = ["RESOLVED", "REJECTED"].includes(status);

  await prisma.$transaction(async (tx) => {
    await tx.dmcaCase.update({
      where: { id: caseId },
      data: {
        status,
        adminNotes: adminNotes ?? null,
        handledById,
        resolvedAt: terminal ? new Date() : null,
      },
    });

    if (status === "RESOLVED" && takeDown) {
      await unpublishTarget(tx, existing.targetType, existing.targetId);
    }

    await tx.auditLog.create({
      data: {
        actorId: handledById,
        action: `dmca.${status.toLowerCase()}`,
        targetType: "DMCA_CASE",
        targetId: caseId,
        metadata: {
          claimantEmail: existing.claimantEmail,
          targetType: existing.targetType,
          targetId: existing.targetId,
          takeDown: takeDown ?? false,
          notes: adminNotes ?? null,
        } as never,
      },
    });
  });

  logger.info({ caseId, status, handler: handledById, takeDown }, "DMCA case resolved");
}

async function unpublishTarget(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  targetType: TargetType,
  targetId: string,
): Promise<void> {
  switch (targetType) {
    case "ARTICLE":
      await tx.article.update({ where: { id: targetId }, data: { status: "UNPUBLISHED" } });
      break;
    case "BOOK":
      await tx.book.update({ where: { id: targetId }, data: { status: "UNPUBLISHED" } });
      break;
    case "CHAPTER":
      await tx.chapter.update({ where: { id: targetId }, data: { status: "UNPUBLISHED" } });
      break;
    case "POST":
      await tx.post.update({ where: { id: targetId }, data: { deletedAt: new Date() } });
      await tx.feedItem.deleteMany({ where: { postId: targetId } });
      break;
    case "COMMENT":
      await tx.comment.update({
        where: { id: targetId },
        data: { status: "DELETED", deletedAt: new Date() },
      });
      break;
    case "PRODUCT":
      await tx.product.update({ where: { id: targetId }, data: { status: "PAUSED" } });
      break;
    case "DRAFT":
      await tx.draft.update({ where: { id: targetId }, data: { deletedAt: new Date() } });
      break;
    case "WORKSPACE":
      await tx.collaborationWorkspace.update({
        where: { id: targetId },
        data: { archivedAt: new Date() },
      });
      break;
    case "WORKSPACE_CHAPTER":
      await tx.chapter.update({ where: { id: targetId }, data: { status: "UNPUBLISHED" } });
      break;
    case "MERGE_REQUEST":
      await tx.mergeRequest.updateMany({
        where: { id: targetId, status: { not: "MERGED" } },
        data: { status: "CLOSED", closedAt: new Date() },
      });
      break;
    case "USER":
      await tx.user.update({ where: { id: targetId }, data: { status: "SUSPENDED" } });
      break;
  }
}
