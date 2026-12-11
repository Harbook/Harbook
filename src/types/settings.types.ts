export interface PlatformSettings {
  platformFeeBps: number;
  refundWindowDays: number;
  payoutMinimumCents: number;
  defaultGatewayKey: string | null;
  checkoutEnabled: boolean;
  payoutsEnabled: boolean;
  checkoutDisabledMessage: string | null;
  sellerOnboardingEnabled: boolean;
  updatedAt: string | null;
  updatedBy: { id: string; username: string } | null;
}

export interface Branding {
  appName: string;
  tagline: string;
  logoUrl: string;
  logoLightUrl: string;
  logoDarkUrl: string;
  faviconUrl: string;
  supportEmail: string;
  updatedAt: string | null;
}

export interface UserPreferences {
  theme: "light" | "dark" | "system";
  readingFontSize: "sm" | "md" | "lg";
  emailDigest: "off" | "daily" | "weekly";
  compactLists: boolean;
  autoplayMedia: boolean;
}

export interface AppSettings {
  locale: string;
  timezone: string;
  preferences: UserPreferences;
}
