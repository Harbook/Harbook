import { env } from "@/config/env";
import { badRequest, forbidden } from "@/server/core/errors";
import { hasFeature } from "@/config/features";
import { createLogger } from "@/server/core/logger";
import { assertQuota, consumeQuota, refundQuota } from "@/server/ai/quota.service";
import { aiRepository } from "@/server/ai/ai.repository";
import { estimateTokens } from "@/server/ai/token.service";
import { getCurrentSubscription } from "@/server/subscriptions/subscription.service";
import { huggingFaceImageProvider } from "@/server/ai/providers/huggingface-image.provider";
import { storeBinary } from "@/server/storage/storage.service";
import { toMasterImage, toThumbnail } from "@/server/storage/upload.service";

const logger = createLogger("ai:cover");

export type CoverStyle =
  "literary" | "noir" | "fantasy" | "scifi" | "minimal" | "botanical" | "editorial" | "abstract";

export type CoverMood = "warm" | "cool" | "moody" | "bright" | "monochrome" | "saturated";

export interface CoverRequestInput {
  title: string;
  subtitle?: string;
  excerpt?: string;
  category?: string;
  style?: CoverStyle;
  mood?: CoverMood;
  prompt?: string;
  negativePrompt?: string;
  width?: number;
  height?: number;
  steps?: number;
  guidanceScale?: number;
  seed?: number;
}

export interface CoverResult {
  usageId: string;
  coverUrl: string;
  thumbnailUrl: string;
  assetId: string;
  thumbnailAssetId: string;
  prompt: string;
  negativePrompt: string;
  seed: number;
  width: number;
  height: number;
  model: string;
  latencyMs: number;
  quota: { requestsRemaining: number; tokensRemaining: number };
}

const STYLE_PROMPTS: Record<CoverStyle, string> = {
  literary:
    "painterly literary book cover, textured oil brushwork, quiet symbolic composition, generous negative space",
  noir: "film-noir book cover, hard chiaroscuro lighting, rain-slick streets, deep shadows, cigarette-smoke haze",
  fantasy:
    "epic fantasy book cover, ornate filigree, luminous magic, sweeping vista, intricate detail",
  scifi:
    "science-fiction book cover, chrome and glass, volumetric light shafts, retro-futurist geometry",
  minimal:
    "minimalist book cover, single bold geometric shape, flat vector shapes, vast empty field",
  botanical:
    "botanical book cover, pressed flowers and leaves, delicate linocut texture, herbarium plate",
  editorial:
    "modern editorial cover, swiss grid composition, bold type-scale shapes, print poster aesthetic",
  abstract: "abstract expressionist cover, gestural ink and pigment, layered translucent washes",
};

const MOOD_PROMPTS: Record<CoverMood, string> = {
  warm: "warm amber and terracotta palette, golden hour glow",
  cool: "cool teal and ink-blue palette, moonlit calm",
  moody: "moody desaturated palette, deep charcoal, single ember accent",
  bright: "bright airy palette, high key lighting, crisp whites",
  monochrome: "monochrome palette, rich blacks and paper whites, silver midtones",
  saturated: "high-chroma saturated palette, vermillion and electric blue accents",
};

const DEFAULT_NEGATIVE =
  "text, letters, words, typography, watermark, signature, logo, blurry, low resolution, jpeg artifacts, distorted faces, extra limbs, frame, border, collage";

/** Cover art is generated without lettering; the platform overlays real type. */
export function buildCoverPrompt(input: CoverRequestInput): string {
  if (input.prompt?.trim()) return input.prompt.trim().slice(0, 1200);

  const style = STYLE_PROMPTS[input.style ?? "literary"];
  const mood = MOOD_PROMPTS[input.mood ?? "moody"];
  const subject = input.excerpt?.trim()
    ? `evoking: ${input.excerpt.trim().slice(0, 260)}`
    : `evoking the theme of "${input.title.trim().slice(0, 120)}"`;

  return [
    style,
    mood,
    input.category ? `genre context: ${input.category}` : null,
    subject,
    "vertical book-cover composition, no lettering, museum-grade print quality, cohesive focal point",
  ]
    .filter(Boolean)
    .join(", ");
}

export async function generateCover(
  userId: string,
  input: CoverRequestInput,
): Promise<CoverResult> {
  if (!env.FEATURE_AI) throw forbidden("AI features are disabled on this platform.");
  if (!input.title.trim() && !input.prompt?.trim()) {
    throw badRequest("Provide a title or a custom prompt.", { field: "title" });
  }

  const subscription = await getCurrentSubscription(userId);
  if (subscription && !hasFeature(subscription.features, "ai.cover")) {
    throw forbidden("Your current plan does not include AI cover generation.");
  }

  const prompt = buildCoverPrompt(input);
  const negativePrompt = input.negativePrompt?.trim().slice(0, 600) || DEFAULT_NEGATIVE;

  // Image models are billed per request; we charge a token-equivalent so the
  // shared monthly budget still governs heavy cover runs.
  const COVER_TOKEN_COST = 2500;
  const promptTokens = estimateTokens(prompt);
  const totalTokens = promptTokens + COVER_TOKEN_COST;
  const quota = await assertQuota(userId, totalTokens);

  // assertQuota reserves the request. Every failure past this point must give it
  // back — including image processing and storage, not just the model call.
  let generated;
  let master;
  let thumb;
  let coverAsset;
  let thumbAsset;

  try {
    generated = await huggingFaceImageProvider.generate({
      prompt,
      negativePrompt,
      width: input.width,
      height: input.height,
      steps: input.steps,
      guidanceScale: input.guidanceScale,
      seed: input.seed,
    });

    master = await toMasterImage(generated.buffer, { maxEdge: 1600, quality: 92 });
    thumb = await toThumbnail(generated.buffer);

    coverAsset = await storeBinary({
      userId,
      buffer: master.buffer,
      kind: "COVER",
      mimeType: master.mimeType,
      extension: "webp",
      folder: "covers",
      width: master.width,
      height: master.height,
    });

    thumbAsset = await storeBinary({
      userId,
      buffer: thumb.buffer,
      kind: "IMAGE",
      mimeType: thumb.mimeType,
      extension: "webp",
      folder: "cover-thumbnails",
      width: thumb.width,
      height: thumb.height,
    });
  } catch (error) {
    await refundQuota(userId).catch((refundError) =>
      logger.error({ err: refundError, userId }, "Quota refund failed after cover error"),
    );
    throw error;
  }

  // Usage telemetry must never discard a cover that was already generated and
  // stored, so a logging failure is downgraded to a warning.
  const recorded = await aiRepository
    .recordUsage({
      userId,
      kind: "COVER",
      provider: huggingFaceImageProvider.key,
      model: generated.model,
      promptTokens,
      completionTokens: COVER_TOKEN_COST,
      totalTokens,
      latencyMs: generated.latencyMs,
      success: true,
    })
    .catch((error) => {
      logger.warn({ err: error, userId }, "Could not record cover usage");
      return null;
    });

  const period = await consumeQuota(userId, totalTokens);
  logger.info({ userId, assetId: coverAsset.id, seed: generated.seed }, "Cover generated");

  return {
    usageId: recorded?.id ?? "",
    coverUrl: coverAsset.url,
    thumbnailUrl: thumbAsset.url,
    assetId: coverAsset.id,
    thumbnailAssetId: thumbAsset.id,
    prompt,
    negativePrompt,
    seed: generated.seed,
    width: master.width,
    height: master.height,
    model: generated.model,
    latencyMs: generated.latencyMs,
    quota: {
      requestsRemaining: Math.max(0, quota.requestsLimit - period.requestsUsed),
      tokensRemaining: Math.max(0, quota.tokensLimit - period.tokensUsed),
    },
  };
}
