import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { notFound } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import { notifyReportOutcome } from "@/server/moderation/reports.service";

const logger = createLogger("admin:reports");

type Params = { id: string };

const resolveSchema = z.object({
  status: z.enum(["RESOLVED", "DISMISSED", "IN_REVIEW"]),
  resolution: z.string().trim().max(1000).optional(),
});

const select = {
  id: true,
  reason: true,
  details: true,
  status: true,
  resolution: true,
  targetType: true,
  targetId: true,
  createdAt: true,
  updatedAt: true,
  reporter: { select: { id: true, username: true, name: true, avatarUrl: true } },
  resolvedBy: { select: { id: true, username: true, name: true } },
};

export const GET = withApi<Params>(
  async (_req, { params }) => {
    // Next.js 15: params is a Promise, so we must await it
    const resolvedParams = await params;
    const { id } = parseParams(resolvedParams, idParamSchema);

    const report = await prisma.report.findUnique({
      where: { id },
      include: {
        reporter: {
          select: { id: true, username: true, name: true, avatarUrl: true, email: true },
        },
        resolvedBy: { select: { id: true, username: true, name: true } },
      },
    });

    if (!report) throw notFound("Report not found");

    let target: unknown = null;
    if (report.targetType === "ARTICLE") {
      target = await prisma.article.findUnique({
        where: { id: report.targetId },
        include: { author: { select: { id: true, username: true, name: true, avatarUrl: true } } },
      });
    } else if (report.targetType === "BOOK") {
      target = await prisma.book.findUnique({
        where: { id: report.targetId },
        include: { author: { select: { id: true, username: true, name: true, avatarUrl: true } } },
      });
    } else if (report.targetType === "POST") {
      target = await prisma.post.findUnique({
        where: { id: report.targetId },
        include: { author: { select: { id: true, username: true, name: true, avatarUrl: true } } },
      });
    } else if (report.targetType === "COMMENT") {
      target = await prisma.comment.findUnique({
        where: { id: report.targetId },
        include: { author: { select: { id: true, username: true, name: true, avatarUrl: true } } },
      });
    } else if (report.targetType === "USER") {
      target = await prisma.user.findUnique({
        where: { id: report.targetId },
        select: {
          id: true,
          username: true,
          name: true,
          avatarUrl: true,
          email: true,
          status: true,
        },
      });
    }

    return ok({ report, target });
  },
  { auth: true, permissions: ["admin:reports"] },
);

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    // Next.js 15: params is a Promise, so we must await it
    const resolvedParams = await params;
    const { id } = parseParams(resolvedParams, idParamSchema);
    const { status, resolution } = await parseBody(req, resolveSchema);

    const existing = await prisma.report.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw notFound("Report not found");

    const updated = await prisma.report.update({
      where: { id },
      data: {
        status,
        resolution: resolution ?? null,
        resolvedById: status === "IN_REVIEW" ? null : auth!.userId,
        updatedAt: new Date(),
      },
      select,
    });

    if (status !== "IN_REVIEW") {
      await notifyReportOutcome(id, status, resolution ?? null);
    }

    logger.info({ reportId: id, actor: auth!.userId, status }, "Report resolved");
    return ok({ report: updated });
  },
  {
    auth: true,
    permissions: ["admin:reports"],
    rateLimit: { limit: 60, windowSeconds: 60, name: "admin:reports:resolve" },
  },
);
