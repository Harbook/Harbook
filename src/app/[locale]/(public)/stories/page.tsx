import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { StoriesDirectory } from "@/components/stories/stories-directory";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "social" });
  return {
    title: t("storiesTitle", { defaultValue: "Stories" }),
    description: t("storiesDesc", { defaultValue: "Moments from people you follow" }),
    alternates: { canonical: "/stories" },
  };
}

/**
 * CHANGE (story-studio): dedicated stories hub. The tray stays the quick
 * strip on /posts; this page is the full directory — own stories management
 * (with a permanent add CTA) plus everyone else's rings in a grid.
 */
export default async function StoriesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <StoriesDirectory />;
}
