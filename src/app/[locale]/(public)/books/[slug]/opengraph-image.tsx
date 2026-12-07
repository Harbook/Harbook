import { ImageResponse } from "next/og";
import { getBranding } from "@/server/branding/branding.service";
import { OG_SIZE, latinSafe, ogCard } from "@/server/og/card";
import { ogBook } from "@/server/og/subjects";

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

  const brand = latinSafe(branding?.appName);

  return new ImageResponse(
    ogCard({
      kind: subject?.kind ?? "Book",
      headline: latinSafe(subject?.title) ?? `@${subject?.authorUsername ?? "author"}`,
      subline: subject ? `@${subject.authorUsername}` : null,
      imageUrl: subject?.imageUrl,
      stats: subject?.stats ?? [],
      brand,
      footer: subject?.path ?? `/books/${slug}`,
    }),
    { ...size },
  );
}