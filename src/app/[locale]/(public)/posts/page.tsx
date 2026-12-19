import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PostsHome } from "@/components/social/posts-home";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "social" });
  return {
    title: t("publicTimeline"),
    description: t("publicFeedDesc"),
    alternates: { canonical: "/posts" },
  };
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
