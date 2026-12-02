import { publicEnv } from "@/config/env";

/** Public site metadata (client-safe). Used by layouts, SEO and emails. */
export const siteConfig = {
  name: publicEnv.NEXT_PUBLIC_APP_NAME,
  description:
    "Publish articles and books, grow your audience, and earn — all in one platform.",
  url: publicEnv.NEXT_PUBLIC_APP_URL,
  ogImage: "/images/og-default.png",
  keywords: [
    "publishing",
    "articles",
    "books",
    "ebooks",
    "writing",
    "marketplace",
    "subscriptions",
    "self-publishing",
  ],
  links: {
    twitter: "https://twitter.com/Harbook",
    github: "https://github.com/Harbook",
    supportEmail: "support@example.com",
  },
  creator: "Harbook",
} as const;

export type SiteConfig = typeof siteConfig;