import Anthropic from "@anthropic-ai/sdk";
import { env } from "@/config/env";
import { serviceUnavailable } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import type {
  CompletionRequest,
  CompletionResult,
  StreamChunk,
} from "@/server/ai/providers/huggingface.provider";

const logger = createLogger("ai:anthropic");

/**
 * Anthropic fallback provider. Used when AI_PRIMARY_PROVIDER=anthropic, or when
 * the primary provider is unavailable and an Anthropic key exists.
 */

function assertConfigured(): void {
  if (!env.ANTHROPIC_API_KEY) throw serviceUnavailable("Anthropic API key is not configured.");
}

function client(): Anthropic {
  // Anthropic uses its own timeout instead of sharing HF_TIMEOUT_MS.
  const timeoutMs = 90_000;
  return new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: timeoutMs });
}

function splitMessages(messages: CompletionRequest["messages"]) {
  const system = messages
    .filter((message) => message.role === "system")
    .map((message) => message.content)
    .join("\n\n");

  const conversation = messages
    .filter((message) => message.role !== "system")
    .map((message) => ({ role: message.role as "user" | "assistant", content: message.content }));

  return { system: system || undefined, conversation };
}

export const anthropicProvider = {
  key: "anthropic" as const,
  model: () => env.ANTHROPIC_MODEL,

  async complete(request: CompletionRequest): Promise<CompletionResult> {
    assertConfigured();
    const { system, conversation } = splitMessages(request.messages);

    try {
      const response = await client().messages.create({
        model: env.ANTHROPIC_MODEL,
        max_tokens: Math.min(request.maxTokens, env.HF_MAX_OUTPUT_TOKENS),
        temperature: request.temperature ?? 0.7,
        ...(system ? { system } : {}),
        messages: conversation.length ? conversation : [{ role: "user", content: "Continue." }],
      });

      const text = response.content
        .map((block) => (block.type === "text" ? block.text : ""))
        .join("")
        .trim();

      if (!text) throw serviceUnavailable("AI provider returned an empty response.");

      return {
        text,
        model: response.model,
        promptTokens: response.usage?.input_tokens ?? null,
        completionTokens: response.usage?.output_tokens ?? null,
      };
    } catch (error) {
      logger.warn({ err: error }, "Anthropic completion failed");
      if (error instanceof Anthropic.APIError) {
        throw serviceUnavailable(`AI provider error (${error.status}).`);
      }
      throw error;
    }
  },

  async *stream(request: CompletionRequest): AsyncGenerator<StreamChunk> {
    assertConfigured();
    const { system, conversation } = splitMessages(request.messages);

    // The Anthropic SDK accepts an abort signal directly, so the stream stops
    // immediately when the client disconnects instead of finishing the request.
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    request.signal?.addEventListener("abort", onAbort, { once: true });

    try {
      const stream = await client().messages.create({
        model: env.ANTHROPIC_MODEL,
        max_tokens: Math.min(request.maxTokens, env.HF_MAX_OUTPUT_TOKENS),
        temperature: request.temperature ?? 0.7,
        stream: true,
        ...(system ? { system } : {}),
        messages: conversation.length ? conversation : [{ role: "user", content: "Continue." }],
      });

      let promptTokens: number | null = null;
      let completionTokens: number | null = null;

      for await (const event of stream) {
        if (request.signal?.aborted || controller.signal.aborted) break;

        if (event.type === "message_start") {
          promptTokens = event.message.usage?.input_tokens ?? null;
        } else if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          yield { delta: event.delta.text };
        } else if (event.type === "message_delta") {
          completionTokens = event.usage?.output_tokens ?? completionTokens;
        }
      }

      yield { delta: "", promptTokens, completionTokens, done: true };
    } catch (error) {
      logger.warn({ err: error }, "Anthropic stream failed");
      if (error instanceof Anthropic.APIError) {
        throw serviceUnavailable(`AI provider error (${error.status}).`);
      }
      throw error;
    } finally {
      request.signal?.removeEventListener("abort", onAbort);
    }
  },
};
