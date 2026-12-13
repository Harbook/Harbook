import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created } from "@/server/core/response";
import { parseBody, z } from "@/server/core/validation";
import { submitFeedback } from "@/server/ai/ai.service";

const schema = z.object({
  usageId: z.string().min(1).max(64).nullish(),
  rating: z.union([z.literal(-1), z.literal(1)]),
  comment: z.string().trim().max(1000).nullish(),
});

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, schema);
    const result = await submitFeedback(auth!.userId, {
      usageId: input.usageId ?? null,
      rating: input.rating,
      comment: input.comment ?? null,
    });
    return created({ feedback: result });
  },
  {
    auth: true,
    permissions: ["ai:use"],
    rateLimit: { limit: 30, windowSeconds: 60, name: "ai:feedback" },
  },
);
