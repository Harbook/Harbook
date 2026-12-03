import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created } from "@/server/core/response";
import { parseBody, z } from "@/server/core/validation";
import { generateCover } from "@/server/ai/cover.service";

const schema = z.object({
  title: z.string().trim().max(200).default(""),
  subtitle: z.string().trim().max(200).optional(),
  excerpt: z.string().trim().max(1200).optional(),
  category: z.string().trim().max(80).optional(),
  style: z
    .enum(["literary", "noir", "fantasy", "scifi", "minimal", "botanical", "editorial", "abstract"])
    .optional(),
  mood: z.enum(["warm", "cool", "moody", "bright", "monochrome", "saturated"]).optional(),
  prompt: z.string().trim().max(1200).optional(),
  negativePrompt: z.string().trim().max(600).optional(),
  width: z.coerce.number().int().min(512).max(1536).optional(),
  height: z.coerce.number().int().min(512).max(1536).optional(),
  steps: z.coerce.number().int().min(10).max(50).optional(),
  guidanceScale: z.coerce.number().min(1).max(20).optional(),
  seed: z.coerce.number().int().min(0).max(2_147_483_647).optional(),
});

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, schema);
    const safeInput = {
      ...input,
      title: input.title ?? "",
    };
    const cover = await generateCover(auth!.userId, safeInput);
    return created({ cover });
  },
  {
    auth: true,
    permissions: ["ai:use"],
    requireVerifiedEmail: true,
    rateLimit: { limit: 6, windowSeconds: 60, name: "covers:generate" },
  },
);
