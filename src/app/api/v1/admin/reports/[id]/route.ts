import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams } from "@/server/core/validation";
import { notFound } from "@/server/core/errors";

type Params = { id: string };

export const GET = withApi<Params>(
  async (_req, { params }) => {
    const { id } = parseParams(params, idParamSchema);

    const report = await prisma.report.findUnique({
      where: { id },
      include: {
        reporter: { select: { id: true, username: true, name: true, avatarUrl: true, email: true } },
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
        select: { id: true, username: true, name: true, avatarUrl: true, email: true, status: true },
      });
    }

    return ok({ report, target });
  },
  { auth: true, permissions: ["admin:reports"] },
);