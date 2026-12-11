import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { AI_SUGGEST_MAX_INPUT_CHARS } from "@/config/constants";
import { verifyAccessToken, getBearerToken } from "@/server/auth/jwt.service";
import { getAuthContext } from "@/server/core/context";
import { isAppError } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import { streamAiAction } from "@/server/ai/ai.service";
import { streamAiResponse } from "@/server/ai/streaming/sse.service";

const logger = createLogger("editor:stream");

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

/**
 * Streaming writing assistant.
 * Uses fetch + ReadableStream on the client (POST body), not EventSource.
 */
export async function POST(req: NextRequest): Promise<Response> {
  const token = req.cookies.get(ACCESS_TOKEN_COOKIE)?.value ?? getBearerToken(req);
  const payload = token ? await verifyAccessToken(token) : null;
  if (!payload) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 },
    );
  }

  const auth = await getAuthContext(req);
  if (!auth || !auth.permissions.includes("ai:use")) {
    return NextResponse.json(
      {
        success: false,
        error: { code: "FORBIDDEN", message: "AI access is not permitted for this account." },
      },
      { status: 403 },
    );
  }
  if (!auth.emailVerified) {
    return NextResponse.json(
      {
        success: false,
        error: { code: "EMAIL_NOT_VERIFIED", message: "Verify your email to use AI assistance." },
      },
      { status: 403 },
    );
  }

  let input: z.infer<typeof schema>;
  try {
    input = schema.parse(await req.json());
  } catch {
    return NextResponse.json(
      {
        success: false,
        error: { code: "VALIDATION_ERROR", message: "Invalid assistant request." },
      },
      { status: 422 },
    );
  }

  try {
    return streamAiResponse((signal) => streamAiAction(auth.userId, input, signal), req.signal);
  } catch (error) {
    logger.warn({ err: error }, "Failed to open AI stream");
    const status = isAppError(error) ? error.status : 500;
    return NextResponse.json(
      {
        success: false,
        error: {
          code: isAppError(error) ? error.code : "INTERNAL",
          message: isAppError(error) ? error.message : "Could not start the assistant.",
        },
      },
      { status },
    );
  }
}
