import { createLogger } from "@/server/core/logger";
import type { StreamChunk } from "@/server/ai/providers/huggingface.provider";

const logger = createLogger("ai:stream-parser");

/**
 * Parses an OpenAI-compatible `text/event-stream` body (Hugging Face router,
 * vLLM, Together, OpenRouter, …) into text deltas.
 *
 * Handles: CRLF framing, multi-line data fields, `[DONE]` sentinel, keep-alive
 * comments, and the trailing usage frame emitted by `stream_options.include_usage`.
 */
export async function* parseOpenAiStream(
  body: ReadableStream<Uint8Array>,
  signal?: AbortSignal,
): AsyncGenerator<StreamChunk> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let promptTokens: number | null = null;
  let completionTokens: number | null = null;

  const onAbort = () => {
    void reader.cancel().catch(() => undefined);
  };
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    while (true) {
      if (signal?.aborted) break;
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      let boundary = buffer.indexOf("\n\n");
      while (boundary !== -1) {
        const rawEvent = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf("\n\n");

        const dataLines = rawEvent
          .split(/\r?\n/)
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trim());

        if (dataLines.length === 0) continue;
        const payload = dataLines.join("\n");
        if (payload === "[DONE]") {
          yield { delta: "", promptTokens, completionTokens, done: true };
          return;
        }

        try {
          const parsed = JSON.parse(payload) as {
            choices?: Array<{ delta?: { content?: string }; finish_reason?: string | null }>;
            usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
            error?: { message?: string };
          };

          if (parsed.error) {
            logger.warn({ error: parsed.error }, "Provider stream error frame");
            continue;
          }
          if (parsed.usage) {
            promptTokens = parsed.usage.prompt_tokens ?? promptTokens;
            completionTokens = parsed.usage.completion_tokens ?? completionTokens;
          }

          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) yield { delta };
        } catch {
          // Ignore malformed keep-alive frames rather than killing the stream.
        }
      }
    }

    yield { delta: "", promptTokens, completionTokens, done: true };
  } finally {
    signal?.removeEventListener("abort", onAbort);
    try {
      reader.releaseLock();
    } catch {
      // Reader already released by cancellation.
    }
  }
}
