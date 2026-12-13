import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody, parseParams, z } from "@/server/core/validation";
import { notFound, badRequest } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("admin:content:remove");

type Params = { type: string; id: string };

const schema = z.object({
  reason: z.string().trim().min(1).max(500),
  permanent: z.boolean().optional(),
});

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { type, id } = parseParams(
      params,
      z.object({ type: z.string(), id: z.string().min(1).max(64) }),
    );
    const { reason, permanent } = await parseBody(req, schema);

    if (type === "article") {
      const article = await prisma.article.findUnique({ where: { id } });
      if (!article) throw notFound("Article not found");

      await prisma.article.update({
        where: { id },
        data: permanent ? { status: "DELETED" as never } : { status: "UNPUBLISHED" },
      });

      await prisma.moderationAction.create({
        data: {
          moderatorId: auth!.userId,
          action: permanent ? "DELETE" : "HIDE",
          targetType: "ARTICLE",
          targetId: id,
          reason,
        },
      });

      logger.info(
        { actor: auth!.userId, target: id, type: "article", permanent },
        "Content removed",
      );
      return ok({ removed: true });
    }

    if (type === "book") {
      const book = await prisma.book.findUnique({ where: { id } });
      if (!book) throw notFound("Book not found");

      await prisma.book.update({
        where: { id },
        data: permanent ? { status: "DELETED" as never } : { status: "UNPUBLISHED" },
      });

      await prisma.moderationAction.create({
        data: {
          moderatorId: auth!.userId,
          action: permanent ? "DELETE" : "HIDE",
          targetType: "BOOK",
          targetId: id,
          reason,
        },
      });

      logger.info({ actor: auth!.userId, target: id, type: "book", permanent }, "Content removed");
      return ok({ removed: true });
    }

    if (type === "comment") {
      const comment = await prisma.comment.findUnique({ where: { id } });
      if (!comment) throw notFound("Comment not found");

      await prisma.comment.update({
        where: { id },
        data: { status: "DELETED", deletedAt: new Date() },
      });

      await prisma.moderationAction.create({
        data: {
          moderatorId: auth!.userId,
          action: "DELETE",
          targetType: "COMMENT",
          targetId: id,
          reason,
        },
      });

      logger.info({ actor: auth!.userId, target: id, type: "comment" }, "Comment removed");
      return ok({ removed: true });
    }

    throw badRequest("Unsupported content type");
  },
  {
    auth: true,
    permissions: ["admin:content"],
    rateLimit: { limit: 30, windowSeconds: 60, name: "admin:content:remove" },
  },
);
