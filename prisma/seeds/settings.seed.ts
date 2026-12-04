import type { PrismaClient } from "@prisma/client";

const DEFAULT_SETTINGS = {
  platformFeeBps: 2000,
  refundWindowDays: 7,
  payoutMinimumCents: 5000,
  defaultGatewayKey: null as string | null,
  checkoutEnabled: false,
  payoutsEnabled: false,
  checkoutDisabledMessage:
    "Checkout is being configured by the platform owner. Please check back soon.",
  sellerOnboardingEnabled: true,
  updatedAt: null,
  updatedBy: null,
};

const DEFAULT_BRANDING = {
  appName: "Harbook",
  tagline: "Publish anything. Reach everyone.",
  logoUrl: "/logo.svg",
  logoLightUrl: "/logo-light.svg",
  logoDarkUrl: "/logo-dark.svg",
  faviconUrl: "/logo.svg",
  supportEmail: "support@example.com",
  updatedAt: null,
};

export async function seedSettings(prisma: PrismaClient): Promise<string> {
  const results: string[] = [];

  const existingPlatform = await prisma.setting.findUnique({ where: { key: "platform" } });
  if (!existingPlatform) {
    await prisma.setting.create({
      data: {
        key: "platform",
        value: DEFAULT_SETTINGS as never,
        description: "Platform-wide marketplace settings",
      },
    });
    results.push("created platform settings");
  } else {
    results.push("platform settings already exist");
  }

  const existingBranding = await prisma.setting.findUnique({ where: { key: "branding" } });
  if (!existingBranding) {
    await prisma.setting.create({
      data: {
        key: "branding",
        value: DEFAULT_BRANDING as never,
        description: "Platform branding and identity",
      },
    });
    results.push("created branding settings");
  } else {
    results.push("branding settings already exist");
  }

  return results.join(", ");
}
