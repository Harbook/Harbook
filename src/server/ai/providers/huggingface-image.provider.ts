import { InferenceClient, InferenceClientError } from "@huggingface/inference";
import { env } from "@/config/env";
import { badRequest, serviceUnavailable } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import { sleep } from "@/lib/utils";

const logger = createLogger("ai:hf-image");

/**
 * Text-to-image through Hugging Face Inference Providers.
 *
 * The legacy api-inference.huggingface.co host was retired and no longer
 * resolves in DNS. Routing is now owned by the official client, which targets
 * the router and picks a serving provider, so no endpoint URL is hardcoded here.
 */

export interface ImageRequest {
  prompt: string;
  negativePrompt?: string;
  width?: number;
  height?: number;
  steps?: number;
  guidanceScale?: number;
  seed?: number;
  signal?: AbortSignal;
}

export interface ImageResult {
  buffer: Buffer;
  mimeType: string;
  model: string;
  seed: number;
  latencyMs: number;
}

const MAX_ATTEMPTS = 2;
const TIMEOUT_MARKER = "HF_IMAGE_TIMEOUT";

/** Derived from the client itself so the union never drifts from the library. */
type ImageProvider = Parameters<InferenceClient["textToImage"]>[0]["provider"];

function resolveProvider(): ImageProvider {
  // Read directly so no env-schema change is required to switch providers.
  const configured = process.env.HF_IMAGE_PROVIDER?.trim();
  return (configured || "auto") as ImageProvider;
}

function snapTo64(value: number, min: number, max: number): number {
  const clamped = Math.min(Math.max(value, min), max);
  return Math.round(clamped / 64) * 64;
}

/**
 * Normalize the provider response into bytes.
 *
 * The declared return type differs across client versions, and providers do not
 * agree on the wire format either: current clients resolve to a Blob, older ones
 * to a base64 data URL, and some providers answer with a plain URL even when
 * binary was requested. The value is therefore inspected at runtime instead of
 * being asserted to a single shape.
 */
async function toImageBytes(output: unknown): Promise<{ bytes: Buffer; mimeType: string }> {
  if (typeof Blob !== "undefined" && output instanceof Blob) {
    const bytes = Buffer.from(await output.arrayBuffer());
    return { bytes, mimeType: output.type?.split(";")[0] || "image/png" };
  }

  if (typeof output === "string") {
    const trimmed = output.trim();

    const dataUrl = /^data:([^;,]+)?;base64,(.+)$/s.exec(trimmed);
    if (dataUrl) {
      const payload = (dataUrl[2] ?? "").replace(/\s/g, "");
      if (!payload) {
        throw serviceUnavailable("The provider returned an empty image payload.");
      }
      return {
        bytes: Buffer.from(payload, "base64"),
        mimeType: dataUrl[1] || "image/png",
      };
    }

    // A few providers return a hosted URL instead of inline bytes.
    if (/^https:\/\//i.test(trimmed)) {
      const response = await fetch(trimmed, {
        signal: AbortSignal.timeout(30_000),
        cache: "no-store",
      });
      if (!response.ok) {
        throw serviceUnavailable(`Provider image URL returned ${response.status}.`);
      }
      return {
        bytes: Buffer.from(await response.arrayBuffer()),
        mimeType: response.headers.get("content-type")?.split(";")[0] || "image/png",
      };
    }
  }

  throw serviceUnavailable(
    "Unexpected image response from the provider. Update @huggingface/inference.",
  );
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && error.message === TIMEOUT_MARKER;
}

/** Cold starts and provider throttling are worth one more attempt. */
function isTransient(error: unknown): boolean {
  if (isTimeout(error)) return true;
  if (!(error instanceof InferenceClientError)) return false;
  const message = error.message.toLowerCase();
  return (
    message.includes("503") ||
    message.includes("429") ||
    message.includes("loading") ||
    message.includes("rate limit") ||
    message.includes("timeout")
  );
}

export const huggingFaceImageProvider = {
  key: "huggingface-image" as const,
  model: () => env.HF_IMAGE_MODEL,

  async generate(request: ImageRequest): Promise<ImageResult> {
    if (!env.HF_TOKEN) {
      throw serviceUnavailable("Hugging Face token is not configured.");
    }
    if (!request.prompt.trim()) {
      throw badRequest("A cover prompt is required.", { field: "prompt" });
    }
    if (request.signal?.aborted) {
      throw serviceUnavailable("Cover generation was cancelled.");
    }

    const client = new InferenceClient(env.HF_TOKEN);
    const provider = resolveProvider();
    const model = env.HF_IMAGE_MODEL;
    const seed = request.seed ?? Math.floor(Math.random() * 2_147_483_647);
    const width = snapTo64(request.width ?? 1024, 512, 1536);
    const height = snapTo64(request.height ?? 1536, 512, 1536);
    const timeoutMs = env.HF_IMAGE_TIMEOUT_MS || 120_000;
    const started = Date.now();

    let lastError: unknown = null;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      if (request.signal?.aborted) {
        throw serviceUnavailable("Cover generation was cancelled.");
      }

      // The client does not document an abort option for this task, so the wait
      // is bounded here. This guarantees the route never hangs a serverless run.
      let timer: ReturnType<typeof setTimeout> | undefined;
      const guard = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(TIMEOUT_MARKER)), timeoutMs);
      });

      try {
        // Widened on purpose: the declared type varies between client versions.
        const output: unknown = await Promise.race([
          client.textToImage({
            provider,
            model,
            inputs: request.prompt,
            parameters: {
              negative_prompt: request.negativePrompt,
              width,
              height,
              num_inference_steps: Math.min(Math.max(request.steps ?? 28, 1), 50),
              guidance_scale: Math.min(Math.max(request.guidanceScale ?? 7, 1), 20),
              seed,
            },
          }),
          guard,
        ]);

        const { bytes, mimeType } = await toImageBytes(output);
        if (bytes.byteLength < 1024) {
          throw serviceUnavailable("The image model returned an empty image.");
        }

        const latencyMs = Date.now() - started;
        logger.info({ provider, model, width, height, latencyMs }, "Cover generated");

        return { buffer: bytes, mimeType, model, seed, latencyMs };
      } catch (error) {
        lastError = error;

        if (request.signal?.aborted) {
          throw serviceUnavailable("Cover generation was cancelled.");
        }

        if (attempt < MAX_ATTEMPTS && isTransient(error)) {
          logger.warn({ attempt, provider, model }, "Cover provider busy — retrying");
          await sleep(4_000);
          continue;
        }
        break;
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    if (isTimeout(lastError)) {
      throw serviceUnavailable(
        "Cover generation timed out. Try fewer steps or a smaller size.",
      );
    }

    // Surface the provider's own reason: a missing Inference Providers permission
    // or an unserved model is otherwise indistinguishable from a generic failure.
    const detail =
      lastError instanceof Error ? lastError.message.slice(0, 300) : String(lastError);
    logger.error({ provider, model, detail }, "Cover generation failed");
    throw serviceUnavailable(`Cover provider error: ${detail}`);
  },
};