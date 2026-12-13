import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody, z } from "@/server/core/validation";
import { getBotConfig, updateBotConfig } from "@/server/bot/bot-config.service";

const schema = z.object({
  name: z.string().trim().min(1).max(50).optional(),
  avatarUrl: z.union([z.string().url(), z.string().startsWith("/")]).optional(),
  enabled: z.boolean().optional(),
  autoReviewEnabled: z.boolean().optional(),
  autoMergeEnabled: z.boolean().optional(),
  securityScanEnabled: z.boolean().optional(),
  coverageThreshold: z.coerce.number().int().min(0).max(100).optional(),
  maxPrSize: z.coerce.number().int().min(1).max(10000).optional(),
  welcomeMessage: z.string().max(500).optional(),
  reviewTemplate: z.string().max(2000).optional(),
});

export const GET = withApi(async () => ok({ config: await getBotConfig(true) }), {
  auth: true,
  permissions: ["admin:settings"],
});

export const PATCH = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, schema);
    const config = await updateBotConfig(input, auth!.userId);
    return ok({ config });
  },
  {
    auth: true,
    permissions: ["admin:settings"],
    rateLimit: { limit: 30, windowSeconds: 60, name: "admin:bot:config" },
  },
);
