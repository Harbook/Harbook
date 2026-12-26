import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChevronLeft } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { getPost } from "@/server/social/post.service";
import { isAppError } from "@/server/core/errors";
import { buildPageMetadata, cleanDescription } from "@/server/seo/metadata";
import { ContentJsonLd } from "@/components/seo/content-jsonld";
import { PostCard } from "@/components/social/post-card";

/**
 * CHANGE (seo-7): first usable image from the post's media array, for both the
 * social card and the schema. Accepts plain strings and { url } objects and
 * rejects anything that is not http(s) or root-relative.
 */
function firstImage(media: unknown[]): string | null {
  if (!Array.isArray(media)) return null;
  for (const item of media) {
    const raw =
      typeof item === "string"
        ? item
        : item && typeof item === "object" && "url" in item
          ? (item as { url?: unknown }).url
          : null;
    if (typeof raw !== "string") continue;
    const value = raw.trim();
    if (!/^(https?:\/\/|\/)/i.test(value)) continue;
    if (/\.(mp4|webm|mov|avi)(\?|$)/i.test(value)) continue;
    return value;
  }
  return null;
}

/**
 * CHANGE (seo): the post body drives the description; canonical includes the
 * locale; empty bodies fall back to an author-aware sentence. Private and
 * followers-only posts stay noindex so their existence is never leaked.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}): Promise<Metadata> {
  const { locale, id } = await params;
  const store = await cookies();
  const token = store.get(ACCESS_TOKEN_COOKIE)?.value;
  const session = token ? await verifyAccessToken(token) : null;

  try {
    const post = await getPost(id, session?.sub ?? null);
    const authorName = post.author.name ?? post.author.username;
    const image = firstImage(post.media);

    return buildPageMetadata({
      locale,
      title: cleanDescription(post.body, authorName, 70),
      description: post.body,
      fallbackDescription: `${authorName} on Harbook`,
      path: `/posts/${id}`,
      type: "article",
      ogImages: image
        ? [{ url: image, alt: cleanDescription(post.body, authorName, 110) }]
        : undefined,
      publishedTime: post.publishedAt,
      authors: [authorName],
      noIndex: post.visibility !== "PUBLIC",
    });
  } catch {
    return buildPageMetadata({
      locale,
      title: "Post",
      description: null,
      path: `/posts/${id}`,
      noIndex: true,
    });
  }
}

export default async function PostPermalinkPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const store = await cookies();
  const token = store.get(ACCESS_TOKEN_COOKIE)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  const viewerId = session?.sub ?? null;

  let post;
  try {
    post = await getPost(id, viewerId);
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") notFound();
    throw error;
  }

  const t = await getTranslations();
  const authorName = post.author.name ?? post.author.username;
  const isPublic = post.visibility === "PUBLIC";

  return (
    <div className="mx-auto max-w-2xl space-y-5 px-4 py-10 sm:px-6 sm:py-14">
      {/* CHANGE (seo-7): only PUBLIC posts emit structured data. */}
      {isPublic && (
        <ContentJsonLd
          kind="post"
          locale={locale}
          path={`/posts/${id}`}
          body={post.body}
          authorName={authorName}
          authorUsername={post.author.username}
          publishedAt={post.publishedAt}
          image={firstImage(post.media)}
          likeCount={post.likeCount}
          commentCount={post.commentCount}
          shareCount={post.shareCount}
          breadcrumb={[
            { name: t("nav.home"), path: "" },
            { name: t("social.publicTimeline"), path: "/posts" },
            { name: authorName, path: `/authors/${post.author.username}` },
          ]}
        />
      )}

      <Link
        href={`/authors/${post.author.username}`}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {authorName}
      </Link>
      <h1 className="text-xl font-semibold tracking-tight">{t("social.post")}</h1>
      <PostCard post={post} defaultCommentsOpen />
      <div className="text-center">
        <Link
          href={`/authors/${post.author.username}?tab=posts`}
          className="text-sm font-medium text-primary hover:underline"
        >
          {t("social.moreFromAuthor")}
        </Link>
      </div>
    </div>
  );
}
