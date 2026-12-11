import { ImageResponse } from "next/og";
import { getPublicProfile } from "@/server/users/profile.service";
import { getBranding } from "@/server/branding/branding.service";
import { OG_SIZE, latinSafe, ogCard } from "@/server/og/card";

export const alt = "Author profile";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({
  params,
}: {
  params: Promise<{ locale: string; username: string }>;
}) {
  const { username } = await params;
  const [profile, branding] = await Promise.all([
    getPublicProfile(username).catch(() => null),
    getBranding().catch(() => null),
  ]);

  return new ImageResponse(
    ogCard({
      kind: "Author",
      headline: `@${username}`,
      subline: profile ? "Author profile" : "Profile not found",
      imageUrl: profile?.avatarUrl,
      imageShape: "avatar",
      stats: profile
        ? [
            { label: "Articles", value: profile.stats.articles },
            { label: "Books", value: profile.stats.books },
            { label: "Posts", value: profile.stats.posts },
            { label: "Followers", value: profile.stats.followers },
          ]
        : [],
      brand: latinSafe(branding?.appName),
      footer: `/authors/${username}`,
    }),
    { ...size },
  );
}
