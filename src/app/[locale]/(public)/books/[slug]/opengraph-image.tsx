import { ImageResponse } from "next/og";
import { getBranding } from "@/server/branding/branding.service";
import { OG_SIZE, latinSafe, ogCard } from "@/server/og/card";
import { ogBook } from "@/server/og/subjects";
import { loadOgImage } from "@/server/og/image-loader";

export const alt = "Book";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { slug } = await params;

  const [subject, branding] = await Promise.all([
    ogBook(slug),
    getBranding().catch(() => null),
  ]);

  // Load the book cover
  const coverImage = await loadOgImage(subject?.imageUrl, 400);

  const brand = latinSafe(branding?.appName) ?? "Harbook";

  return new ImageResponse(
    ogCard({
      kind: null, // No "BOOK" badge
      headline: latinSafe(subject?.title) ?? `@${subject?.authorUsername ?? "author"}`,
      subline: subject ? `@${subject.authorUsername}` : null,
      imageUrl: coverImage,
      imageShape: "cover",
      stats: subject?.stats ?? [],
      brand,
      footer: null, // No path in footer
    }),
    { ...size },
  );
}