import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { prisma } from "@/server/database/prisma";
import { buildPageMetadata } from "@/server/seo/metadata";
import { PostsHome } from "@/components/social/posts-home";

/**
 * CHANGE (seo): /posts and /feed used to share the SAME description key
 * (social.publicFeedDesc), so Google saw two duplicate listings. This page now
 * describes itself with live numbers — public post count and how many accounts
 * actually publish — and carries a locale-aware canonical + hreflang.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "seo" });
  const tSocial = await getTranslations({ locale, namespace: "social" });

  const [posts, authors] = await Promise.all([
    prisma.post.count({ where: { visibility: "PUBLIC", deletedAt: null } }),
    prisma.user.count({
      where: {
        status: "ACTIVE",
        posts: { some: { visibility: "PUBLIC", deletedAt: null } },
      },
    }),
  ]);

  return buildPageMetadata({
    locale,
    title: tSocial("publicTimeline"),
    description: t("postsDesc", {
      defaultValue:
        "{posts} public posts from {authors} writers on Harbook — fresh ideas, stories and discussions every day.",
      posts,
      authors,
    }),
    path: "/posts",
  });
}

/**
 * CHANGE (social-home): public social timeline.
 * Guests can browse; signed-in users get the composer and personal sidebar.
 * The middleware sends signed-in visitors of "/" here, making this the
 * de-facto home page for members.
 */
export default async function PostsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <PostsHome />;
}
