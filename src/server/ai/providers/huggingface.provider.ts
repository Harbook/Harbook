import { env } from "@/config/env";
import { badRequest, serviceUnavailable } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import { parseOpenAiStream } from "@/server/ai/streaming/stream-parser";

const logger = createLogger("ai:huggingface");

/**
 * Hugging Face router provider (OpenAI-compatible /chat/completions).
 * Default model: Qwen/Qwen2.5-7B-Instruct via https://router.huggingface.co/v1
 */

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface CompletionRequest {
  messages: ChatMessage[];
  maxTokens: number;
  temperature?: number;
  signal?: AbortSignal;
}

export interface CompletionResult {
  text: string;
  model: string;
  promptTokens: number | null;
  completionTokens: number | null;
}

export interface StreamChunk {
  delta: string;
  promptTokens?: number | null;
  completionTokens?: number | null;
  done?: boolean;
}

function assertConfigured(): void {
  if (!env.HF_TOKEN) throw serviceUnavailable("Hugging Face token is not configured.");
}

function endpoint(): string {
  return `${env.HF_BASE_URL.replace(/\/$/, "")}/chat/completions`;
}

function headers(): Record<string, string> {
  return {
    authorization: `Bearer ${env.HF_TOKEN}`,
    "content-type": "application/json",
    accept: "application/json",
  };
}

async function readError(response: Response): Promise<string> {
  const body = await response.text().catch(() => "");
  return body.slice(0, 400);
}

export const huggingFaceProvider = {
  key: "huggingface" as const,
  model: () => env.HF_MODEL,

  async complete(request: CompletionRequest): Promise<CompletionResult> {
    assertConfigured();

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), env.HF_TIMEOUT_MS);
    request.signal?.addEventListener("abort", () => controller.abort(), { once: true });

    try {
      const response = await fetch(endpoint(), {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          model: env.HF_MODEL,
          messages: request.messages,
          max_tokens: Math.min(request.maxTokens, env.HF_MAX_OUTPUT_TOKENS),
          temperature: request.temperature ?? 0.7,
          stream: false,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const detail = await readError(response);
        logger.warn({ status: response.status, detail }, "HF completion failed");
        if (response.status === 400 || response.status === 422) {
          throw badRequest(`AI provider rejected the request: ${detail}`);
        }
        throw serviceUnavailable(`AI provider error (${response.status}). ${detail}`);
      }

      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
        model?: string;
      };

      const text = data.choices?.[0]?.message?.content ?? "";
      if (!text.trim()) throw serviceUnavailable("AI provider returned an empty response.");

      return {
        text,
        model: data.model ?? env.HF_MODEL,
        promptTokens: data.usage?.prompt_tokens ?? null,
        completionTokens: data.usage?.completion_tokens ?? null,
      };
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        throw serviceUnavailable("AI provider timed out. Try a shorter prompt.");
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  },

  async *stream(request: CompletionRequest): AsyncGenerator<StreamChunk> {
    assertConfigured();

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), env.HF_TIMEOUT_MS);
    request.signal?.addEventListener("abort", () => controller.abort(), { once: true });

    try {
      const response = await fetch(endpoint(), {
        method: "POST",
        headers: { ...headers(), accept: "text/event-stream" },
        body: JSON.stringify({
          model: env.HF_MODEL,
          messages: request.messages,
          max_tokens: Math.min(request.maxTokens, env.HF_MAX_OUTPUT_TOKENS),
          temperature: request.temperature ?? 0.7,
          stream: true,
          stream_options: { include_usage: true },
        }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const detail = await readError(response);
        logger.warn({ status: response.status, detail }, "HF stream failed");
        throw serviceUnavailable(`AI provider error (${response.status}). ${detail}`);
      }

      for await (const chunk of parseOpenAiStream(response.body, request.signal)) {
        yield chunk;
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        throw serviceUnavailable("AI stream timed out.");
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  },
};
