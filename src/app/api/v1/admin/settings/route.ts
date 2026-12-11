import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody, parseQuery, z } from "@/server/core/validation";
import { getPlatformSettings, updatePlatformSettings } from "@/server/payments/settings.service";
import { checkPdfService, pdfEngineAvailable } from "@/server/formatting/pdf.service";
import { listAdapters } from "@/server/payments/gateway-registry";
import { cloudinaryProvider } from "@/server/storage/cloudinary.provider";
import { s3Provider } from "@/server/storage/s3.provider";
import { env } from "@/config/env";

const schema = z.object({
  platformFeeBps: z.coerce.number().int().min(0).max(10_000).optional(),
  refundWindowDays: z.coerce.number().int().min(0).max(365).optional(),
  payoutMinimumCents: z.coerce.number().int().min(0).max(1_000_000_00).optional(),
  defaultGatewayKey: z.string().max(64).nullable().optional(),
  checkoutEnabled: z.boolean().optional(),
  payoutsEnabled: z.boolean().optional(),
  checkoutDisabledMessage: z.string().max(500).nullable().optional(),
  sellerOnboardingEnabled: z.boolean().optional(),
});

const querySchema = z.object({ diagnostics: z.coerce.boolean().optional() });

export const GET = withApi(
  async (req: NextRequest) => {
    const { diagnostics } = parseQuery(req, querySchema);
    const settings = await getPlatformSettings();

    if (!diagnostics) return ok({ settings });

    const pdf = await checkPdfService();
    return ok({
      settings,
      diagnostics: {
        pdf: { ...pdf, engines: pdfEngineAvailable() },
        ai: {
          primary: env.AI_PRIMARY_PROVIDER,
          huggingface: Boolean(env.HF_TOKEN),
          anthropic: Boolean(env.ANTHROPIC_API_KEY),
          imageModel: env.HF_IMAGE_MODEL,
          enabled: env.FEATURE_AI,
        },
        storage: {
          active: env.STORAGE_PROVIDER,
          cloudinary: cloudinaryProvider.isConfigured(),
          s3: s3Provider.isConfigured(),
        },
        gateways: listAdapters().map((adapter) => ({ key: adapter.key, name: adapter.name })),
        email: {
          provider: env.EMAIL_PROVIDER,
          configured: Boolean(env.RESEND_API_KEY || env.BREVO_API_KEY || env.SMTP_HOST),
        },
      },
    });
  },
  { auth: true, permissions: ["admin:settings"] },
);

export const PATCH = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, schema);
    const next = await updatePlatformSettings(input, { id: auth!.userId, username: "admin" });
    return ok({ settings: next });
  },
  {
    auth: true,
    permissions: ["admin:settings"],
    rateLimit: { limit: 30, windowSeconds: 60, name: "admin:settings" },
  },
);
