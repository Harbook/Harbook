import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody, z } from "@/server/core/validation";
import { AI_SUGGEST_MAX_INPUT_CHARS } from "@/config/constants";
import { runAiAction } from "@/server/ai/ai.service";

const schema = z.object({
  action: z.enum(["continue", "rewrite", "summarize", "titles", "outline", "expand"]),
  text: z
    .string()
    .min(1)
    .max(AI_SUGGEST_MAX_INPUT_CHARS * 2),
  title: z.string().max(200).optional(),
  tone: z.enum(["neutral", "vivid", "formal", "friendly", "academic", "persuasive"]).optional(),
  length: z.enum(["short", "medium", "long"]).optional(),
  language: z.string().max(12).optional(),
  instruction: z.string().max(500).optional(),
});

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, schema, { maxBytes: 200_000 });
    const result = await runAiAction(auth!.userId, input);
    return ok(result);
  },
  {
    auth: true,
    permissions: ["ai:use"],
    requireVerifiedEmail: true,
    rateLimit: { limit: 20, windowSeconds: 60, name: "ai:suggest" },
  },
);
