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

    const dmcaCase = await prisma.dmcaCase.findUnique({
      where: { id },
      include: {
        handledBy: { select: { id: true, username: true, name: true } },
      },
    });

    if (!dmcaCase) throw notFound("DMCA case not found");

    let target: unknown = null;
    if (dmcaCase.targetType === "ARTICLE") {
      target = await prisma.article.findUnique({
        where: { id: dmcaCase.targetId },
        include: { author: { select: { id: true, username: true, name: true, avatarUrl: true, email: true } } },
      });
    } else if (dmcaCase.targetType === "BOOK") {
      target = await prisma.book.findUnique({
        where: { id: dmcaCase.targetId },
        include: { author: { select: { id: true, username: true, name: true, avatarUrl: true, email: true } } },
      });
    } else if (dmcaCase.targetType === "CHAPTER") {
      target = await prisma.chapter.findUnique({
        where: { id: dmcaCase.targetId },
        include: {
          book: { include: { author: { select: { id: true, username: true, name: true, avatarUrl: true, email: true } } } },
        },
      });
    } else if (dmcaCase.targetType === "POST") {
      target = await prisma.post.findUnique({
        where: { id: dmcaCase.targetId },
        include: { author: { select: { id: true, username: true, name: true, avatarUrl: true, email: true } } },
      });
    } else if (dmcaCase.targetType === "COMMENT") {
      target = await prisma.comment.findUnique({
        where: { id: dmcaCase.targetId },
        include: { author: { select: { id: true, username: true, name: true, avatarUrl: true, email: true } } },
      });
    }

    return ok({ case: dmcaCase, target });
  },
  { auth: true, permissions: ["admin:dmca"] },
);