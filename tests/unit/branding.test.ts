import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/database/prisma", () => ({ prisma: {} }));
vi.mock("@/config/env", () => ({ env: { NODE_ENV: "test" } }));
vi.mock("@/server/core/logger", () => ({
  createLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}));

import { BRANDING_DEFAULTS, normalizeBranding } from "@/server/branding/branding.service";

describe("normalizeBranding", () => {
  it("returns defaults for empty input", () => {
    expect(normalizeBranding(null)).toEqual(BRANDING_DEFAULTS);
    expect(normalizeBranding({})).toEqual(BRANDING_DEFAULTS);
  });

  it("trims and keeps valid values", () => {
    const result = normalizeBranding({
      appName: "  Harbook  ",
      tagline: "  Write freely.  ",
      logoUrl: "https://cdn.example.com/logo.svg",
      supportEmail: "HELP@EXAMPLE.COM",
    });
    expect(result.appName).toBe("Harbook");
    expect(result.tagline).toBe("Write freely.");
    expect(result.logoUrl).toBe("https://cdn.example.com/logo.svg");
    expect(result.logoLightUrl).toBe("https://cdn.example.com/logo.svg");
    expect(result.logoDarkUrl).toBe("https://cdn.example.com/logo.svg");
    expect(result.faviconUrl).toBe("https://cdn.example.com/logo.svg");
    expect(result.supportEmail).toBe("help@example.com");
  });

  it("rejects unsafe asset URLs and falls back", () => {
    const result = normalizeBranding({ logoUrl: "javascript:alert(1)" });
    expect(result.logoUrl).toBe(BRANDING_DEFAULTS.logoUrl);
  });

  it("keeps explicit light/dark variants", () => {
    const result = normalizeBranding({
      logoUrl: "/logo.svg",
      logoLightUrl: "/logo-light.svg",
      logoDarkUrl: "/logo-dark.svg",
    });
    expect(result.logoLightUrl).toBe("/logo-light.svg");
    expect(result.logoDarkUrl).toBe("/logo-dark.svg");
  });
});
