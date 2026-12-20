import { ImageResponse } from "next/og";
import { getBranding } from "@/server/branding/branding.service";
import { OG_SIZE, latinSafe, ogCard } from "@/server/og/card";
import { ogArticle } from "@/server/og/subjects";
import { loadOgImage } from "@/server/og/image-loader";

export const alt = "Article";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { slug } = await params;

  const [subject, branding] = await Promise.all([
    ogArticle(slug),
    getBranding().catch(() => null),
  ]);

  const coverImage = await loadOgImage(subject?.imageUrl, 400);

  const brand = latinSafe(branding?.appName) ?? "Harbook";

  return new ImageResponse(
    ogCard({
      kind: null,
      headline: latinSafe(subject?.title) ?? `@${subject?.authorUsername ?? "author"}`,
      subline: subject ? `@${subject.authorUsername}` : null,
      imageUrl: coverImage,
      imageShape: "cover",
      stats: subject?.stats ?? [],
      brand,
      footer: null,
    }),
    { ...size },
  );
}