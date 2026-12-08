import { env } from "@/config/env";
import { badRequest, serviceUnavailable } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import { sleep } from "@/lib/utils";

const logger = createLogger("ai:hf-image");

/**
 * Hugging Face text-to-image provider (Stable Diffusion XL by default).
 * The Inference API answers 503 while a model warms up; we retry with the
 * server's own `estimated_time` hint before giving up.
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

const MAX_RETRIES = 3;

function assertConfigured(): void {
  if (!env.HF_TOKEN) throw serviceUnavailable("Hugging Face token is not configured.");
}

function endpoint(): string {
  return `${env.HF_IMAGE_BASE_URL.replace(/\/$/, "")}/models/${env.HF_IMAGE_MODEL}`;
}

function snapTo64(value: number, min: number, max: number): number {
  const clamped = Math.min(Math.max(value, min), max);
  return Math.round(clamped / 64) * 64;
}

export const huggingFaceImageProvider = {
  key: "huggingface-image" as const,
  model: () => env.HF_IMAGE_MODEL,

  async generate(request: ImageRequest): Promise<ImageResult> {
    assertConfigured();

    if (!request.prompt.trim())
      throw badRequest("A cover prompt is required.", { field: "prompt" });

    const seed = request.seed ?? Math.floor(Math.random() * 2_147_483_647);
    const width = snapTo64(request.width ?? 1024, 512, 1536);
    const height = snapTo64(request.height ?? 1536, 512, 1536);
    const started = Date.now();

    const body = JSON.stringify({
      inputs: request.prompt,
      parameters: {
        negative_prompt:
          request.negativePrompt ??
          "text, letters, watermark, signature, logo, blurry, low quality, distorted anatomy, extra limbs, frame, border",
        width,
        height,
        num_inference_steps: Math.min(Math.max(request.steps ?? 28, 10), 50),
        guidance_scale: Math.min(Math.max(request.guidanceScale ?? 7, 1), 20),
        seed,
      },
      options: { wait_for_model: true, use_cache: false },
    });

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      if (request.signal?.aborted) throw serviceUnavailable("Cover generation was cancelled.");

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), env.HF_IMAGE_TIMEOUT_MS);
      request.signal?.addEventListener("abort", () => controller.abort(), { once: true });

      try {
        const response = await fetch(endpoint(), {
          method: "POST",
          headers: {
            authorization: `Bearer ${env.HF_TOKEN}`,
            "content-type": "application/json",
            accept: "image/png",
            "x-wait-for-model": "true",
          },
          body,
          signal: controller.signal,
        });

        const contentType = response.headers.get("content-type") ?? "";

        if (response.ok && contentType.startsWith("image/")) {
          const arrayBuffer = await response.arrayBuffer();
          if (arrayBuffer.byteLength < 1024) {
            throw serviceUnavailable("The image model returned an empty image.");
          }
          return {
            buffer: Buffer.from(arrayBuffer),
            mimeType: contentType.split(";")[0] ?? "image/png",
            model: env.HF_IMAGE_MODEL,
            seed,
            latencyMs: Date.now() - started,
          };
        }

        const payload = (await response.json().catch(() => null)) as {
          error?: string;
          estimated_time?: number;
        } | null;

        if (response.status === 503 && attempt < MAX_RETRIES) {
          const waitSeconds = Math.min(Math.max(payload?.estimated_time ?? 12, 4), 25);
          logger.info({ attempt, waitSeconds }, "Cover model warming up — retrying");
          await sleep(waitSeconds * 1000);
          continue;
        }

        if (response.status === 400 || response.status === 422) {
          throw badRequest(
            `The image model rejected the prompt: ${payload?.error ?? "invalid parameters"}`,
          );
        }

        logger.warn({ status: response.status, error: payload?.error }, "Cover generation failed");
        throw serviceUnavailable(
          payload?.error
            ? `Cover model error: ${payload.error}`
            : `Cover model unavailable (${response.status}). Try again shortly.`,
        );
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          if (attempt < MAX_RETRIES) continue;
          throw serviceUnavailable(
            "Cover generation timed out. Try fewer steps or a smaller size.",
          );
        }
        throw error;
      } finally {
        clearTimeout(timer);
      }
    }

    throw serviceUnavailable("Cover model is still loading. Try again in a minute.");
  },
};
