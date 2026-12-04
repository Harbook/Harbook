import type { MetadataRoute } from "next";
import { getBranding } from "@/server/branding/branding.service";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const branding = await getBranding();

  return {
    name: branding.appName,
    short_name: branding.appName.split(/\s+/)[0] ?? branding.appName,
    description: branding.tagline,
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#faf7f0",
    theme_color: "#1B263B",
    icons: [
      {
        src: branding.faviconUrl || branding.logoUrl,
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      { src: branding.logoUrl, sizes: "any", type: "image/svg+xml", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "New draft", short_name: "Write", url: "/editor" },
      { name: "My library", short_name: "Library", url: "/library" },
      { name: "Wallet", short_name: "Wallet", url: "/wallet" },
    ],
  };
}
