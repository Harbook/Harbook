import type { MetadataRoute } from "next";
import { getBranding } from "@/server/branding/branding.service";

/**
 * Dynamic web manifest served at /manifest.webmanifest.
 * CHANGE (seo): added the raster PNG icon (PWA install prompts on Android
 * want a PNG; Google's icon surfaces are raster-first) and categories.
 * Branding stays fully dynamic. For full installability, generate sized
 * 192x192 / 512x512 PNGs later and add them with explicit `sizes`.
 */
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
    categories: ["books", "education", "productivity"],
    icons: [
      {
        src: branding.faviconUrl || branding.logoUrl,
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      { src: branding.logoUrl, sizes: "any", type: "image/svg+xml", purpose: "maskable" },
      { src: "/Harbook.png", type: "image/png", purpose: "any" },
    ],
    shortcuts: [
      { name: "New draft", short_name: "Write", url: "/editor" },
      { name: "My library", short_name: "Library", url: "/library" },
      { name: "Wallet", short_name: "Wallet", url: "/wallet" },
    ],
  };
}
