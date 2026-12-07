import { ImageResponse } from "next/og";
import { getBranding } from "@/server/branding/branding.service";
import { OG_SIZE, latinSafe, ogCard } from "@/server/og/card";
import { ogPost } from "@/server/og/subjects";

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

  const brand = latinSafe(branding?.appName);

  return new ImageResponse(
    ogCard({
      kind: "Post",
      headline: `@${subject?.authorUsername ?? "author"}`,
      subline: latinSafe(subject?.title),
      imageUrl: subject?.imageUrl,
      imageShape: "avatar",
      stats: subject?.stats ?? [],
      brand,
      footer: subject?.path ?? `/posts/${id}`,
    }),
    { ...size },
  );
}