import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody, z } from "@/server/core/validation";
import { getBranding, updateBranding } from "@/server/branding/branding.service";

const assetUrl = z.union([z.string().url(), z.string().startsWith("/")]);

const schema = z.object({
  appName: z.string().trim().min(1).max(80).optional(),
  tagline: z.string().trim().max(160).optional(),
  logoUrl: assetUrl.optional(),
  logoLightUrl: assetUrl.optional(),
  logoDarkUrl: assetUrl.optional(),
  faviconUrl: assetUrl.optional(),
  supportEmail: z.string().email().optional(),
});

export const GET = withApi(async () => ok({ branding: await getBranding(true) }), {
  auth: true,
  permissions: ["admin:settings"],
});

export const PATCH = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, schema);
    const branding = await updateBranding(input, auth!.userId);
    return ok({ branding });
  },
  {
    auth: true,
    permissions: ["admin:settings"],
    rateLimit: { limit: 30, windowSeconds: 60, name: "admin:branding" },
  },
);
