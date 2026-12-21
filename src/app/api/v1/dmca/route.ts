import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { created } from "@/server/core/response";
import { emailSchema, parseBody, z } from "@/server/core/validation";
import { badRequest, notFound } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("dmca:intake");

const submitSchema = z.object({
  claimantName: z.string().trim().min(2).max(120),
  claimantEmail: emailSchema,
  claimantPhone: z.string().trim().max(40).nullish(),
  originalWorkUrl: z.string().url().max(500),
  targetType: z.enum(["ARTICLE", "BOOK", "CHAPTER", "POST", "COMMENT"]),
  targetId: z.string().min(1).max(64),
  description: z.string().trim().min(20).max(4000),
  signature: z.string().trim().min(2).max(120),
  goodFaith: z.literal(true),
  accurate: z.literal(true),
});

async function assertTargetExists(targetType: string, targetId: string): Promise<void> {
  const row =
    targetType === "ARTICLE"
      ? await prisma.article.findUnique({ where: { id: targetId }, select: { id: true } })
      : targetType === "BOOK"
        ? await prisma.book.findUnique({ where: { id: targetId }, select: { id: true } })
        : targetType === "CHAPTER"
          ? await prisma.chapter.findUnique({ where: { id: targetId }, select: { id: true } })
          : targetType === "POST"
            ? await prisma.post.findUnique({ where: { id: targetId }, select: { id: true } })
            : await prisma.comment.findUnique({ where: { id: targetId }, select: { id: true } });

  if (!row) throw notFound("The reported content does not exist");
}

/** Public DMCA intake. Review happens in /admin/dmca. */
export const POST = withApi(
  async (req: NextRequest) => {
    const input = await parseBody(req, submitSchema);
    await assertTargetExists(input.targetType, input.targetId);

    const openCase = await prisma.dmcaCase.findFirst({
      where: {
        claimantEmail: input.claimantEmail,
        targetType: input.targetType,
        targetId: input.targetId,
        status: { in: ["RECEIVED", "UNDER_REVIEW", "COUNTER_NOTICE"] },
      },
      select: { id: true },
    });
    if (openCase) throw badRequest("You already have an open claim for this content.");

    const record = await prisma.dmcaCase.create({
      data: {
        claimantName: input.claimantName,
        claimantEmail: input.claimantEmail,
        claimantPhone: input.claimantPhone ?? null,
        originalWorkUrl: input.originalWorkUrl,
        targetType: input.targetType,
        targetId: input.targetId,
        description: input.description,
        signature: input.signature,
        goodFaith: true,
        accurate: true,
        status: "RECEIVED",
      },
      select: { id: true, createdAt: true },
    });

    logger.info(
      { caseId: record.id, targetType: input.targetType, targetId: input.targetId },
      "DMCA claim received",
    );
    return created({ caseId: record.id, receivedAt: record.createdAt.toISOString() });
  },
  { rateLimit: { limit: 3, windowSeconds: 300, name: "dmca:submit" } },
);
