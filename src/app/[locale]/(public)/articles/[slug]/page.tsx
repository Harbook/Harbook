import { cache } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { Clock, Eye, Lock, MessageSquare, Tag } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { ROLE_PERMISSIONS } from "@/config/permissions";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { prisma } from "@/server/database/prisma";
import { getReadableArticle } from "@/server/content/content-access.service";
import { isAppError } from "@/server/core/errors";
import { buildPageMetadata } from "@/server/seo/metadata";
import { ContentJsonLd } from "@/components/seo/content-jsonld";
import { ArticleContent } from "@/components/articles/article-content";
import { BuyButton } from "@/components/marketplace/buy-button";
import { EngagementBar } from "@/components/shared/engagement-bar";
import { AmbientCover } from "@/components/shared/ambient-cover";
import { ReadAloudPlayer } from "@/components/reader/read-aloud-player";
import { formatCompact, formatCurrency, formatDate } from "@/lib/format";
import { CommentList } from "@/components/social/comment-list";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { RecommendationsSection } from "@/components/shared/recommendations-section";
import { LibraryDownloadButton } from "@/components/library/library-download-button";
import { CoverWithLock } from "@/components/shared/cover-with-lock";
import { ContributorCredits } from "@/components/collaboration/contributor-credits";

/**
 * CHANGE (seo-7): React.cache dedupes this row across generateMetadata and the
 * page body within one request — the structured data gets updatedAt/wordCount
 * for free, with no second database round-trip.
 * getReadableArticle is never used here: it increments view counters.
 */
const loadArticleSeo = cache((slug: string) =>
  prisma.article.findUnique({
    where: { slug },
    select: {
      title: true,
      seoTitle: true,
      seoDescription: true,
      excerpt: true,
      contentText: true,
      coverImageUrl: true,
      status: true,
      wordCount: true,
      publishedAt: true,
      updatedAt: true,
      author: { select: { name: true, username: true } },
    },
  }),
);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const t = await getTranslations({ locale, namespace: "seo" });
  const article = await loadArticleSeo(slug);

  if (!article || article.status !== "PUBLISHED") {
    return buildPageMetadata({
      locale,
      title: article?.seoTitle ?? article?.title ?? "Article",
      description: null,
      path: `/articles/${slug}`,
      noIndex: true,
    });
  }

  const authorName = article.author.name ?? article.author.username;

  return buildPageMetadata({
    locale,
    title: article.seoTitle ?? article.title,
    description: article.seoDescription ?? article.excerpt ?? article.contentText.slice(0, 240),
    fallbackDescription: t("articleFallbackDesc", {
      defaultValue: "{title} — an article by {author} on Harbook.",
      title: article.title,
      author: authorName,
    }),
    path: `/articles/${slug}`,
    type: "article",
    // CHANGE (seo-7): alt text on the social image, not just the URL.
    ogImages: article.coverImageUrl
      ? [{ url: article.coverImageUrl, alt: article.title }]
      : undefined,
    publishedTime: article.publishedAt?.toISOString() ?? null,
    modifiedTime: article.updatedAt.toISOString(),
    authors: [authorName],
  });
}

export default async function ArticleDetailPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const t = await getTranslations();
  const store = await cookies();
  const token = store.get(ACCESS_TOKEN_COOKIE)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  const viewer = {
    userId: session?.sub ?? null,
    permissions: session ? [...(ROLE_PERMISSIONS[session.role] ?? [])] : [],
  };

  let data: Awaited<ReturnType<typeof getReadableArticle>>;
  try {
    data = await getReadableArticle(slug, viewer);
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") notFound();
    throw error;
  }

  // CHANGE (access-control): priceCents/currencyCode come from the service
  // response so the CTA always reflects the live record.
  const { article, content, contentText, locked, accessReason, priceCents, currencyCode } = data;
  const requiresSubscription = accessReason === "subscription_required";
  const authorHref = `/authors/${article.author.username}`;
  const authorName = article.author.name ?? article.author.username;

  // Cached above — no extra query.
  const seo = await loadArticleSeo(slug);

  return (
    <div className="relative isolate min-h-dvh" data-ambient="true">
      {/* CHANGE (seo-7): Article + BreadcrumbList structured data. */}
      {seo && (
        <ContentJsonLd
          kind="article"
          locale={locale}
          path={`/articles/${slug}`}
          title={seo.title}
          description={seo.seoDescription ?? seo.excerpt}
          image={seo.coverImageUrl}
          publishedAt={seo.publishedAt?.toISOString() ?? null}
          modifiedAt={seo.updatedAt.toISOString()}
          authorName={authorName}
          authorUsername={article.author.username}
          wordCount={seo.wordCount}
          section={article.category?.name ?? null}
          keywords={article.tags.map((tag) => tag.name)}
          breadcrumb={[
            { name: t("nav.home"), path: "" },
            { name: t("nav.articles"), path: "/articles" },
            ...(article.category
              ? [
                  {
                    name: article.category.name,
                    path: `/categories/${article.category.slug}`,
                  },
                ]
              : []),
            { name: article.title, path: `/articles/${slug}` },
          ]}
        />
      )}

      {/* Full-viewport backdrop derived from this article's cover. */}
      <AmbientCover coverUrl={article.coverImageUrl} scope="page" intensity="strong" />

      <article className="relative z-10">
        <header className="ambient-rule border-b">
          <div className="mx-auto max-w-3xl px-4 pb-12 pt-16 sm:px-6">
            <div className="stage-in stage-1 flex flex-wrap items-center gap-2">
              {article.category && (
                <Link href={`/articles?category=${article.category.slug}`}>
                  <Badge className="bg-primary text-primary-foreground">
                    {article.category.name}
                  </Badge>
                </Link>
              )}
              {article.access === "FREE" ? (
                <Badge variant="success">{t("common.free")}</Badge>
              ) : (
                <Badge className="gap-1 bg-[hsl(var(--amber))] text-[hsl(var(--warning-foreground))]">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  {article.access === "PAID"
                    ? formatCurrency(priceCents, currencyCode, locale)
                    : t("common.subscribersOnly")}
                </Badge>
              )}
            </div>

            <h1 className="stage-in stage-2 mt-5 text-balance text-4xl font-bold leading-tight tracking-tight drop-shadow-sm sm:text-5xl">
              {article.title}
            </h1>

            {article.excerpt && (
              <p className="stage-in stage-3 mt-5 text-pretty text-lg leading-8 text-foreground/80">
                {article.excerpt}
              </p>
            )}

            <div className="stage-in stage-4 ambient-rule mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 border-t pt-6">
              <Link href={authorHref} className="group flex items-center gap-3">
                <Avatar src={article.author.avatarUrl} name={authorName} />
                <div>
                  <p className="text-sm font-semibold group-hover:text-primary">{authorName}</p>
                  <p className="text-xs text-muted-foreground">@{article.author.username}</p>
                </div>
              </Link>

              <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                {article.publishedAt && <span>{formatDate(article.publishedAt, locale)}</span>}
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("common.minRead", { minutes: article.readingMinutes })}
                </span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  {formatCompact(article.viewCount, locale)}
                </span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  {formatCompact(article.commentCount, locale)}
                </span>
              </div>
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
          {article.coverImageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={article.coverImageUrl}
              // CHANGE (seo-7): a real description instead of alt="" — this is
              // the article's primary image and belongs in image search.
              alt={article.title}
              className="mb-8 h-64 w-full rounded-2xl border border-white/15 object-cover shadow-2xl sm:h-80"
            />
          )}

          {locked ? (
            <div className="space-y-8">
              <p className="text-pretty text-lg leading-8 text-foreground/80">{contentText}</p>

              <div className="glass-panel-strong space-y-5 rounded-2xl border p-8 text-center">
                <CoverWithLock
                  coverUrl={article.coverImageUrl}
                  title={article.title}
                  type="ARTICLE"
                  locked
                  size="sm"
                  className="mx-auto"
                />
                <h2 className="text-xl font-semibold tracking-tight">
                  {requiresSubscription ? t("common.subscribersOnly") : t("common.paid")}
                </h2>
                <p className="mx-auto max-w-md text-sm leading-7 text-muted-foreground">
                  {article.access === "PAID"
                    ? formatCurrency(priceCents, currencyCode, locale)
                    : t("planFeatures.subscriberContent")}
                </p>
                <BuyButton
                  targetType="ARTICLE"
                  targetId={article.id}
                  targetSlug={article.slug}
                  priceCents={priceCents}
                  currencyCode={currencyCode}
                  access={article.access as "FREE" | "PAID" | "SUBSCRIBERS"}
                  className="mx-auto"
                />
                <div className="flex justify-center gap-2">
                  <Link
                    href="/marketplace"
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    {t("marketplace.title")}
                  </Link>
                  <span className="text-xs text-muted-foreground">·</span>
                  <Link
                    href="/pricing"
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    {t("common.subscribersOnly")}
                  </Link>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="glass-panel-strong rounded-2xl border p-6 sm:p-9">
                <ReadAloudPlayer
                  text={contentText}
                  lang={locale}
                  title={article.title}
                  className="mb-8"
                />
                <ArticleContent content={content} dropCap />
              </div>

              {session && (
                <div className="glass-panel mt-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4">
                  <p className="text-sm font-medium">{t("library.ownedHint")}</p>
                  <LibraryDownloadButton targetType="ARTICLE" targetId={article.id} />
                </div>
              )}

              <div className="ambient-rule mt-8 border-t pt-6">
                <EngagementBar
                  targetType="ARTICLE"
                  targetId={article.id}
                  initialLikeCount={article.likeCount}
                  initialCommentCount={article.commentCount}
                  shareUrl={`/articles/${article.slug}`}
                  shareTitle={article.title}
                />
              </div>

              {article.tags.length > 0 && (
                <div className="mt-8 flex flex-wrap items-center gap-2">
                  <Tag className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  {article.tags.map((tag) => (
                    <Link key={tag.id} href={`/articles?tag=${encodeURIComponent(tag.slug)}`}>
                      <Badge
                        variant="outline"
                        className="border-[hsl(var(--teal)/0.4)] backdrop-blur-sm"
                      >
                        #{tag.name}
                      </Badge>
                    </Link>
                  ))}
                </div>
              )}

              <div className="glass-panel mt-10 flex flex-wrap items-center gap-4 rounded-2xl border p-6">
                <Link href={authorHref} className="group flex min-w-0 flex-1 items-center gap-4">
                  <Avatar src={article.author.avatarUrl} name={authorName} size="lg" />
                  <div className="min-w-0">
                    <p className="text-xs uppercase tracking-widest text-muted-foreground">
                      {t("common.by")}
                    </p>
                    <p className="truncate text-lg font-semibold group-hover:text-primary">
                      {authorName}
                    </p>
                    <p className="truncate text-sm text-muted-foreground">
                      @{article.author.username}
                    </p>
                  </div>
                </Link>
                <Link
                  href={`/articles?authorId=${article.author.id}`}
                  className="inline-flex h-10 items-center rounded-lg border px-4 text-sm font-medium hover:bg-accent"
                >
                  {t("common.viewAll")}
                </Link>
              </div>
            </>
          )}
        </div>

        {!locked && (
          <div className="mx-auto max-w-3xl px-4 pb-10 sm:px-6">
            <ContributorCredits targetType="ARTICLE" targetId={article.id} />
          </div>
        )}

        <section id="comments" className="mx-auto max-w-3xl px-4 pb-16 sm:px-6">
          <div className="glass-panel rounded-2xl border p-6">
            <CommentList targetType="ARTICLE" targetId={article.id} />
          </div>
        </section>

        {!locked && (
          <RecommendationsSection type="article" contentId={article.id} locale={locale} />
        )}
      </article>
    </div>
  );
}
