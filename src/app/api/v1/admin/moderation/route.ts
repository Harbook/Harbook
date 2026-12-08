import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";

export const GET = withApi(
  async () => {
    const since = new Date(Date.now() - 7 * 86_400_000);

    const [
      openReports,
      inReviewReports,
      openDmcaCases,
      suspendedUsers,
      bannedUsers,
      actionsLast7Days,
    ] = await Promise.all([
      prisma.report.count({ where: { status: "OPEN" } }),
      prisma.report.count({ where: { status: "IN_REVIEW" } }),
      prisma.dmcaCase.count({
        where: { status: { in: ["RECEIVED", "UNDER_REVIEW", "COUNTER_NOTICE"] } },
      }),
      prisma.user.count({ where: { status: "SUSPENDED" } }),
      prisma.user.count({ where: { status: "BANNED" } }),
      prisma.moderationAction.count({ where: { createdAt: { gte: since } } }),
    ]);

    return ok({
      stats: {
        openReports,
        inReviewReports,
        openDmcaCases,
        suspendedUsers,
        bannedUsers,
        actionsLast7Days,
      },
    });
  },
  { auth: true, permissions: ["admin:moderation"] },
);
