import { env } from "@/config/env";
import { AI_SUGGEST_MAX_INPUT_CHARS } from "@/config/constants";
import { badRequest } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import { assertQuota, consumeQuota, refundQuota } from "@/server/ai/quota.service";
import { aiRepository } from "@/server/ai/ai.repository";
import { buildUsage, clampContext, estimateTokens } from "@/server/ai/token.service";
import {
  huggingFaceProvider,
  type ChatMessage,
  type StreamChunk,
} from "@/server/ai/providers/huggingface.provider";
import { anthropicProvider } from "@/server/ai/providers/anthropic.provider";
import type { AiStreamEvent } from "@/server/ai/streaming/sse.service";

const logger = createLogger("ai:service");

export type AiAction = "continue" | "rewrite" | "summarize" | "titles" | "outline" | "expand";
export type AiTone = "neutral" | "vivid" | "formal" | "friendly" | "academic" | "persuasive";
export type AiLength = "short" | "medium" | "long";

export interface AiRequestInput {
  action: AiAction;
  /** Selected text or the surrounding document text. */
  text: string;
  /** Optional document title for context. */
  title?: string;
  tone?: AiTone;
  length?: AiLength;
  language?: string;
  /** Extra instruction from the writer. */
  instruction?: string;
}

export interface AiResult {
  usageId: string;
  action: AiAction;
  text: string;
  provider: string;
  model: string;
  tokens: { prompt: number; completion: number; total: number; estimated: boolean };
  quota: { requestsRemaining: number; tokensRemaining: number };
}

const LENGTH_TOKENS: Record<AiLength, number> = { short: 220, medium: 520, long: 900 };

const TONE_GUIDE: Record<AiTone, string> = {
  neutral: "clear, balanced and unadorned",
  vivid: "vivid, sensory and specific, with concrete imagery",
  formal: "formal, precise and composed",
  friendly: "warm, direct and conversational",
  academic: "analytical, careful and citation-aware",
  persuasive: "confident, benefit-led and momentum-building",
};

const ACTION_GUIDE: Record<AiAction, string> = {
  continue:
    "Continue the manuscript naturally from where it stops. Do not repeat the last sentence.",
  rewrite:
    "Rewrite the supplied passage, preserving its meaning and facts while improving clarity and rhythm.",
  summarize: "Summarise the supplied text into a tight abstract that keeps every key claim.",
  titles:
    "Propose distinct, compelling titles for the supplied text. Return one title per line, no numbering.",
  outline: "Produce a structured outline with headings and one-line beats for the supplied text.",
  expand:
    "Expand the supplied passage with supporting detail, examples and texture without inventing facts.",
};

function activeProvider() {
  if (env.AI_PRIMARY_PROVIDER === "anthropic" && env.ANTHROPIC_API_KEY) return anthropicProvider;
  if (env.HF_TOKEN) return huggingFaceProvider;
  if (env.ANTHROPIC_API_KEY) return anthropicProvider;
  return huggingFaceProvider;
}

function fallbackProvider() {
  const primary = activeProvider();
  if (primary.key === "huggingface" && env.ANTHROPIC_API_KEY) return anthropicProvider;
  if (primary.key === "anthropic" && env.HF_TOKEN) return huggingFaceProvider;
  return null;
}

function buildMessages(input: AiRequestInput): ChatMessage[] {
  const language = input.language === "ar" ? "Arabic" : input.language === "en" ? "English" : null;
  const tone = TONE_GUIDE[input.tone ?? "neutral"];
  const length = input.length ?? "medium";

  const system = [
    "You are an expert literary editor and writing partner inside a publishing platform.",
    ACTION_GUIDE[input.action],
    `Write in a ${tone} register.`,
    length === "short"
      ? "Keep the response brief."
      : length === "long"
        ? "Develop the response fully with several paragraphs."
        : "Keep the response to a few tight paragraphs.",
    language ? `Respond in ${language}.` : "Respond in the same language as the supplied text.",
    "Return only the requested prose. No preamble, no explanations, no markdown fences.",
    "Never fabricate statistics, quotes, citations or named sources.",
  ].join(" ");

  const context = clampContext(input.text.trim(), AI_SUGGEST_MAX_INPUT_CHARS);
  const userParts = [
    input.title ? `Document title: ${input.title}` : null,
    input.instruction ? `Additional instruction: ${input.instruction.trim()}` : null,
    "Text:",
    context,
  ].filter(Boolean);

  return [
    { role: "system", content: system },
    { role: "user", content: userParts.join("\n\n") },
  ];
}

function promptText(messages: ChatMessage[]): string {
  return messages.map((message) => message.content).join("\n\n");
}

export async function runAiAction(userId: string, input: AiRequestInput): Promise<AiResult> {
  if (!input.text.trim())
    throw badRequest("Provide some text for the assistant to work with.", { field: "text" });

  const messages = buildMessages(input);
  const prompt = promptText(messages);
  const maxTokens = LENGTH_TOKENS[input.length ?? "medium"];
  const estimate = estimateTokens(prompt) + maxTokens;

  const quota = await assertQuota(userId, estimate);
  const started = Date.now();

  const primary = activeProvider();
  let provider = primary;
  let completion;

  try {
    completion = await primary.complete({
      messages,
      maxTokens,
      temperature: input.tone === "vivid" ? 0.85 : 0.65,
    });
  } catch (error) {
    const fallback = fallbackProvider();
    if (!fallback) {
      await refundQuota(userId);
      throw error;
    }
    logger.warn(
      { err: error, from: primary.key, to: fallback.key },
      "Falling back to secondary AI provider",
    );
    provider = fallback;
    try {
      completion = await fallback.complete({ messages, maxTokens, temperature: 0.7 });
    } catch (fallbackError) {
      await refundQuota(userId);
      throw fallbackError;
    }
  }

  const usage = buildUsage({
    promptText: prompt,
    completionText: completion.text,
    reportedPrompt: completion.promptTokens,
    reportedCompletion: completion.completionTokens,
  });

  const recorded = await aiRepository
    .recordUsage({
      userId,
      kind:
        input.action === "titles"
          ? "TITLE"
          : input.action === "summarize"
            ? "SUMMARIZE"
            : input.action === "rewrite"
              ? "REWRITE"
              : "SUGGEST",
      provider: provider.key,
      model: completion.model,
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      totalTokens: usage.totalTokens,
      latencyMs: Date.now() - started,
      success: true,
    })
    .catch((error) => {
      // Telemetry must never discard a completion the writer already paid for.
      logger.warn({ err: error, userId }, "Could not record AI usage");
      return null;
    });

  const period = await consumeQuota(userId, usage.totalTokens);

  return {
    usageId: recorded?.id ?? "",
    action: input.action,
    text: completion.text.trim(),
    provider: provider.key,
    model: completion.model,
    tokens: {
      prompt: usage.promptTokens,
      completion: usage.completionTokens,
      total: usage.totalTokens,
      estimated: usage.estimated,
    },
    quota: {
      requestsRemaining: Math.max(0, quota.requestsLimit - period.requestsUsed),
      tokensRemaining: Math.max(0, quota.tokensLimit - period.tokensUsed),
    },
  };
}

/** Streaming variant used by /editor/stream. Emits SSE-ready events. */
export async function* streamAiAction(
  userId: string,
  input: AiRequestInput,
  signal: AbortSignal,
): AsyncGenerator<AiStreamEvent> {
  if (!input.text.trim())
    throw badRequest("Provide some text for the assistant to work with.", { field: "text" });

  const messages = buildMessages(input);
  const prompt = promptText(messages);
  const maxTokens = LENGTH_TOKENS[input.length ?? "medium"];
  const estimate = estimateTokens(prompt) + maxTokens;

  const quota = await assertQuota(userId, estimate);
  const provider = activeProvider();
  const started = Date.now();

  yield {
    event: "start",
    data: {
      action: input.action,
      provider: provider.key,
      model: provider.model(),
      requestsRemaining: quota.requestsRemaining,
    },
  };

  let accumulated = "";
  let reportedPrompt: number | null = null;
  let reportedCompletion: number | null = null;
  let producedAny = false;

  try {
    const iterator = provider.stream({
      messages,
      maxTokens,
      temperature: input.tone === "vivid" ? 0.85 : 0.65,
      signal,
    });

    for await (const chunk of iterator as AsyncGenerator<StreamChunk>) {
      if (signal.aborted) break;
      if (chunk.promptTokens !== undefined && chunk.promptTokens !== null)
        reportedPrompt = chunk.promptTokens;
      if (chunk.completionTokens !== undefined && chunk.completionTokens !== null) {
        reportedCompletion = chunk.completionTokens;
      }
      if (chunk.delta) {
        accumulated += chunk.delta;
        producedAny = true;
        yield { event: "delta", data: { text: chunk.delta } };
      }
      if (chunk.done) break;
    }
  } catch (error) {
    if (!producedAny) await refundQuota(userId);
    throw error;
  }

  if (!accumulated.trim()) {
    await refundQuota(userId);
    throw badRequest("The assistant returned nothing. Try rephrasing your instruction.");
  }

  const usage = buildUsage({
    promptText: prompt,
    completionText: accumulated,
    reportedPrompt,
    reportedCompletion,
  });

  const recorded = await aiRepository
    .recordUsage({
      userId,
      kind:
        input.action === "titles"
          ? "TITLE"
          : input.action === "summarize"
            ? "SUMMARIZE"
            : input.action === "rewrite"
              ? "REWRITE"
              : "SUGGEST",
      provider: provider.key,
      model: provider.model(),
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      totalTokens: usage.totalTokens,
      latencyMs: Date.now() - started,
      success: true,
    })
    .catch((error) => {
      logger.warn({ err: error, userId }, "Could not record AI usage (stream)");
      return null;
    });

  const period = await consumeQuota(userId, usage.totalTokens);

  yield {
    event: "usage",
    data: {
      usageId: recorded?.id ?? "",
      tokens: usage.totalTokens,
      estimated: usage.estimated,
      requestsRemaining: Math.max(0, quota.requestsLimit - period.requestsUsed),
      tokensRemaining: Math.max(0, quota.tokensLimit - period.tokensUsed),
      text: accumulated.trim(),
    },
  };
}

export async function submitFeedback(
  userId: string,
  input: { usageId?: string | null; rating: number; comment?: string | null },
) {
  if (![-1, 1].includes(input.rating)) {
    throw badRequest("Rating must be -1 or 1.", { field: "rating" });
  }
  const record = await aiRepository.createFeedback({
    userId,
    usageId: input.usageId ?? null,
    rating: input.rating,
    comment: input.comment?.trim() || null,
  });
  return { id: record.id, receivedAt: record.createdAt.toISOString() };
}
