import { ImageResponse } from "next/og";
import { getBranding } from "@/server/branding/branding.service";
import { OG_SIZE, latinSafe, ogCard } from "@/server/og/card";
import { loadOgImage } from "@/server/og/image-loader";

export const alt = "Publishing platform";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image() {
  const branding = await getBranding().catch(() => null);
  const brand = latinSafe(branding?.appName) ?? "Harbook";

  // Load the platform logo
  const logoImage = await loadOgImage(branding?.logoUrl, 200);

  return new ImageResponse(
    ogCard({
      kind: null,
      headline: brand,
      subline: latinSafe(branding?.tagline),
      imageUrl: logoImage,
      imageShape: "avatar",
      brand,
      footer: null,
    }),
    { ...size },
  );
}
