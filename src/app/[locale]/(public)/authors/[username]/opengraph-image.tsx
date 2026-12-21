import { ImageResponse } from "next/og";
import { getBranding } from "@/server/branding/branding.service";
import { getPublicProfile } from "@/server/users/profile.service";
import { OG_SIZE, latinSafe, ogCard } from "@/server/og/card";
import { loadOgImages } from "@/server/og/image-loader";

export const alt = "Author profile";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({
  params,
}: {
  params: Promise<{ locale: string; username: string }>;
}) {
  const { username } = await params;

  // Fetch profile and branding in parallel
  const [profile, branding] = await Promise.all([
    getPublicProfile(username).catch(() => null),
    getBranding().catch(() => null),
  ]);

  // Load images in parallel (avatar + cover)
  const images = await loadOgImages({
    avatar: profile?.avatarUrl,
    cover: profile?.coverUrl,
  });

  const brand = latinSafe(branding?.appName) ?? "Harbook";

  return new ImageResponse(
    ogCard({
      // No "AUTHOR" badge
      kind: null,
      headline: `@${username}`,
      // No "Author profile" subline — show name if available
      subline: profile?.name ? latinSafe(profile.name) : null,
      // Avatar shown next to headline
      avatarUrl: images.avatar,
      // Cover as background
      coverImageUrl: images.cover,
      // No separate main image for authors
      imageUrl: null,
      // Stats
      stats: profile
        ? [
            { label: "Articles", value: profile.stats.articles },
            { label: "Books", value: profile.stats.books },
            { label: "Posts", value: profile.stats.posts },
            { label: "Followers", value: profile.stats.followers },
          ]
        : [],
      brand,
      // No footer path
      footer: null,
    }),
    { ...size },
  );
}
