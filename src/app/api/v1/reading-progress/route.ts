import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, ok } from "@/server/core/response";
import { parseBody, parseQuery, z } from "@/server/core/validation";
import {
  getReadingProgress,
  upsertReadingProgress,
} from "@/server/analytics/reading-progress.service";

const updateSchema = z.object({
  bookId: z.string().min(1).max(64),
  chapterId: z.string().min(1).max(64).nullish(),
  percentComplete: z.coerce.number().min(0).max(100),
  secondsSpent: z.coerce.number().int().min(0).max(1_000_000).default(0),
});

const querySchema = z.object({
  bookId: z.string().min(1).max(64),
});

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const { bookId } = parseQuery(req, querySchema);
    const progress = await getReadingProgress(auth!.userId, bookId);
    return ok({ progress });
  },
  { auth: true },
);

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, updateSchema);
    await upsertReadingProgress({
      userId: auth!.userId,
      bookId: input.bookId,
      chapterId: input.chapterId ?? null,
      percentComplete: input.percentComplete,
      secondsSpent: input.secondsSpent ?? 0,
    });
    return created({ saved: true });
  },
  { auth: true, rateLimit: { limit: 60, windowSeconds: 60, name: "reading-progress" } },
);
