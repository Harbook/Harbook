import { ImageResponse } from "next/og";
import { getBranding } from "@/server/branding/branding.service";
import { OG_SIZE, latinSafe, ogCard } from "@/server/og/card";
import { ogPost } from "@/server/og/subjects";
import { loadOgImage } from "@/server/og/image-loader";

export const alt = "Post";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { id } = await params;

  const [subject, branding] = await Promise.all([
    ogPost(id),
    getBranding().catch(() => null),
  ]);

  // Load avatar for the post author
  const avatarImage = await loadOgImage(subject?.imageUrl, 200);

  const brand = latinSafe(branding?.appName) ?? "Harbook";

  return new ImageResponse(
    ogCard({
      kind: null,
      headline: `@${subject?.authorUsername ?? "author"}`,
      subline: latinSafe(subject?.title),
      avatarUrl: avatarImage,
      imageUrl: null,
      imageShape: "avatar",
      stats: subject?.stats ?? [],
      brand,
      footer: null,
    }),
    { ...size },
  );
}