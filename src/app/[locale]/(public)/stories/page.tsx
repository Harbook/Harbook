import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { prisma } from "@/server/database/prisma";
import { buildPageMetadata } from "@/server/seo/metadata";
import { StoriesDirectory } from "@/components/stories/stories-directory";

/**
 * CHANGE (seo): live story count in the description, locale-aware canonical and
 * hreflang. Deliberately NOINDEX: every story dies after 24 hours and guests
 * only ever see a login prompt here, so indexing this URL would create a thin
 * page full of dead links. Remove `noIndex` if you ever make stories permanent.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "seo" });
  const tSocial = await getTranslations({ locale, namespace: "social" });

  const count = await prisma.story.count({
    where: { visibility: "PUBLIC", expiresAt: { gt: new Date() } },
  });

  return buildPageMetadata({
    locale,
    title: tSocial("storiesTitle", { defaultValue: "Stories" }),
    description: t("storiesDesc", {
      defaultValue:
        "{count} live stories on Harbook right now — moments from writers and creators, each available for 24 hours.",
      count,
    }),
    path: "/stories",
    noIndex: true,
  });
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
