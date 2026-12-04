import { createLogger } from "@/server/core/logger";

const logger = createLogger("ai:sse");

export interface AiStreamEvent {
  event: "start" | "delta" | "usage" | "done" | "error";
  data: unknown;
  id?: string;
}

export function formatAiFrame(message: AiStreamEvent): string {
  const lines: string[] = [];
  if (message.id) lines.push(`id: ${message.id}`);
  lines.push(`event: ${message.event}`);
  const payload = typeof message.data === "string" ? message.data : JSON.stringify(message.data);
  for (const line of payload.split("\n")) lines.push(`data: ${line}`);
  lines.push("", "");
  return lines.join("\n");
}

export const SSE_HEADERS = {
  "content-type": "text/event-stream; charset=utf-8",
  "cache-control": "no-cache, no-transform",
  connection: "keep-alive",
  "x-accel-buffering": "no",
} as const;

/**
 * Wraps an async generator of AI events into a Response.
 * Guarantees a terminal `done` or `error` frame and always closes the stream,
 * so the browser never hangs on an aborted request.
 */
export function streamAiResponse(
  producer: (signal: AbortSignal) => AsyncGenerator<AiStreamEvent>,
  requestSignal?: AbortSignal,
): Response {
  const encoder = new TextEncoder();
  const controller = new AbortController();

  if (requestSignal) {
    if (requestSignal.aborted) controller.abort();
    else requestSignal.addEventListener("abort", () => controller.abort(), { once: true });
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(streamController) {
      let closed = false;
      const send = (event: AiStreamEvent) => {
        if (closed) return;
        try {
          streamController.enqueue(encoder.encode(formatAiFrame(event)));
        } catch {
          closed = true;
        }
      };

      try {
        for await (const event of producer(controller.signal)) {
          if (controller.signal.aborted) break;
          send(event);
        }
        send({ event: "done", data: { ok: true } });
      } catch (error) {
        logger.warn({ err: error }, "AI stream terminated with error");
        send({
          event: "error",
          data: {
            message: error instanceof Error ? error.message : "AI stream failed.",
          },
        });
      } finally {
        closed = true;
        try {
          streamController.close();
        } catch {
          // Already closed by the client disconnecting.
        }
      }
    },
    cancel() {
      controller.abort();
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
}
