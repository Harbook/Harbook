import type { Prisma, ReportStatus, TargetType } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { badRequest, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { createLogger } from "@/server/core/logger";
import { createNotification } from "@/server/notifications/notification.service";
import type { Paginated, PaginationQuery } from "@/types/api.types";

const logger = createLogger("moderation:reports");

export const REPORT_REASONS = [
  "spam",
  "harassment",
  "hate",
  "sexual",
  "violence",
  "misinformation",
  "copyright",
  "impersonation",
  "other",
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

export interface ReportView {
  id: string;
  targetType: TargetType;
  targetId: string;
  reason: string;
  details: string | null;
  status: ReportStatus;
  createdAt: string;
}

async function assertTargetExists(targetType: TargetType, targetId: string): Promise<void> {
  const row =
    targetType === "ARTICLE"
      ? await prisma.article.findUnique({ where: { id: targetId }, select: { id: true } })
      : targetType === "BOOK"
        ? await prisma.book.findUnique({ where: { id: targetId }, select: { id: true } })
        : targetType === "CHAPTER"
          ? await prisma.chapter.findUnique({ where: { id: targetId }, select: { id: true } })
          : targetType === "POST"
            ? await prisma.post.findUnique({ where: { id: targetId }, select: { id: true } })
            : targetType === "COMMENT"
              ? await prisma.comment.findUnique({ where: { id: targetId }, select: { id: true } })
              : targetType === "USER"
                ? await prisma.user.findUnique({ where: { id: targetId }, select: { id: true } })
                : targetType === "PRODUCT"
                  ? await prisma.product.findUnique({
                      where: { id: targetId },
                      select: { id: true },
                    })
                  : targetType === "WORKSPACE"
                    ? await prisma.collaborationWorkspace.findUnique({
                        where: { id: targetId },
                        select: { id: true },
                      })
                    : targetType === "WORKSPACE_CHAPTER"
                      ? await prisma.chapter.findUnique({
                          where: { id: targetId },
                          select: { id: true },
                        })
                      : targetType === "MERGE_REQUEST"
                        ? await prisma.mergeRequest.findUnique({
                            where: { id: targetId },
                            select: { id: true },
                          })
                        : await prisma.draft.findUnique({
                            where: { id: targetId },
                            select: { id: true },
                          });

  if (!row) throw notFound("The reported item no longer exists.");
}

export async function submitReport(
  reporterId: string,
  input: {
    targetType: TargetType;
    targetId: string;
    reason: ReportReason;
    details?: string | null;
  },
): Promise<ReportView> {
  await assertTargetExists(input.targetType, input.targetId);

  const duplicate = await prisma.report.findFirst({
    where: {
      reporterId,
      targetType: input.targetType,
      targetId: input.targetId,
      status: { in: ["OPEN", "IN_REVIEW"] },
    },
    select: { id: true },
  });
  if (duplicate) throw badRequest("You already reported this item. Our team is reviewing it.");

  const report = await prisma.report.create({
    data: {
      reporterId,
      targetType: input.targetType,
      targetId: input.targetId,
      reason: input.reason,
      details: input.details?.trim() || null,
      status: "OPEN",
    },
  });

  // Escalate immediately when a single item attracts several independent reports.
  const openCount = await prisma.report.count({
    where: {
      targetType: input.targetType,
      targetId: input.targetId,
      status: { in: ["OPEN", "IN_REVIEW"] },
    },
  });
  if (openCount >= 3) {
    await prisma.report.updateMany({
      where: { targetType: input.targetType, targetId: input.targetId, status: "OPEN" },
      data: { status: "IN_REVIEW" },
    });
    logger.warn(
      { targetType: input.targetType, targetId: input.targetId, openCount },
      "Report threshold reached",
    );
  }

  logger.info(
    { reportId: report.id, targetType: input.targetType, reason: input.reason },
    "Report submitted",
  );

  return {
    id: report.id,
    targetType: report.targetType,
    targetId: report.targetId,
    reason: report.reason,
    details: report.details,
    status: report.status,
    createdAt: report.createdAt.toISOString(),
  };
}

export async function listMyReports(
  reporterId: string,
  query: PaginationQuery,
): Promise<Paginated<ReportView>> {
  const { page, pageSize, skip, take } = getPagination(query);
  const where: Prisma.ReportWhereInput = { reporterId };

  const [rows, total] = await Promise.all([
    prisma.report.findMany({ where, skip, take, orderBy: { createdAt: "desc" } }),
    prisma.report.count({ where }),
  ]);

  return paginatedResult(
    rows.map((row) => ({
      id: row.id,
      targetType: row.targetType,
      targetId: row.targetId,
      reason: row.reason,
      details: row.details,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
    })),
    total,
    page,
    pageSize,
  );
}

/** Called by the admin resolver so the reporter learns the outcome. */
export async function notifyReportOutcome(
  reportId: string,
  status: ReportStatus,
  resolution: string | null,
): Promise<void> {
  const report = await prisma.report.findUnique({
    where: { id: reportId },
    select: { reporterId: true, targetType: true },
  });
  if (!report) return;

  await createNotification({
    userId: report.reporterId,
    type: "system",
    title: status === "RESOLVED" ? "Your report was actioned" : "Your report was reviewed",
    body: resolution?.slice(0, 140) ?? `Target: ${report.targetType}`,
    data: { kind: "report", reportId, status },
  }).catch(() => undefined);
}
