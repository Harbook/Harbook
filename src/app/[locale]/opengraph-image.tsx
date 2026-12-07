import { ImageResponse } from "next/og";
import { getBranding } from "@/server/branding/branding.service";
import { OG_SIZE, latinSafe, ogCard } from "@/server/og/card";

export const alt = "Publishing platform";
export const size = OG_SIZE;
export const contentType = "image/png";

/**
 * Platform-wide fallback card. Every route without its own image file inherits
 * this one, so static pages (home, explore, authors, pricing) stay shareable.
 */
export default async function Image() {
  const branding = await getBranding().catch(() => null);
  const brand = latinSafe(branding?.appName);

  return new ImageResponse(
    ogCard({
      kind: "Platform",
      headline: brand ?? "Harbook",
      subline: latinSafe(branding?.tagline),
      imageUrl: branding?.logoUrl || null,
      imageShape: "avatar",
      brand,
    }),
    { ...size },
  );
}
