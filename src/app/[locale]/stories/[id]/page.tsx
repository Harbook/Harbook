import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { prisma } from "@/server/database/prisma";
import { buildPageMetadata, cleanDescription } from "@/server/seo/metadata";
import { StoryViewerModal } from "@/components/stories/story-viewer-modal";

/**
 * CHANGE (seo): this route had NO metadata at all, so it inherited the site
 * tagline. It now generates a title/description from the story itself.
 *
 * SECURITY: metadata is rendered for ANY visitor of the URL, while the story
 * body is permission-checked client-side. Only PUBLIC, non-expired stories may
 * expose their text or author here — PRIVATE / FOLLOWERS stories get a neutral
 * title so nothing leaks into <title>, OG cards or search snippets.
 *
 * Always noindex: 24-hour content has no lasting index value.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}): Promise<Metadata> {
  const { locale, id } = await params;
  const t = await getTranslations({ locale, namespace: "seo" });

  const story = await prisma.story.findUnique({
    where: { id },
    select: {
      textOverlay: true,
      visibility: true,
      expiresAt: true,
      author: { select: { name: true, username: true } },
    },
  });

  const isPublic =
    story?.visibility === "PUBLIC" && story.expiresAt.getTime() > Date.now();

  if (!story || !isPublic) {
    return buildPageMetadata({
      locale,
      title: t("storyTitle", { defaultValue: "Story" }),
      description: null,
      path: `/stories/${id}`,
      noIndex: true,
    });
  }

  const authorName = story.author.name ?? story.author.username;

  return buildPageMetadata({
    locale,
    title: cleanDescription(
      story.textOverlay,
      t("storyTitleFallback", { defaultValue: "Story by {author}", author: authorName }),
      70,
    ),
    description: story.textOverlay,
    fallbackDescription: t("storyDescFallback", {
      defaultValue: "A 24-hour story by {author} on Harbook.",
      author: authorName,
    }),
    path: `/stories/${id}`,
    noIndex: true,
  });
}

export default async function StoryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <StoryViewerModal storyId={id} />;
}