import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { Clock, Eye, Lock, MessageSquare, Tag } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { ROLE_PERMISSIONS } from "@/config/permissions";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { getReadableArticle } from "@/server/content/content-access.service";
import { isAppError } from "@/server/core/errors";
import { ArticleContent } from "@/components/articles/article-content";
import { BuyButton } from "@/components/marketplace/buy-button";
// import { CommentList } from "@/components/social";
import { EngagementBar } from "@/components/shared/engagement-bar";
// import { Avatar, Badge } from "@/components/ui";
import { formatCompact, formatCurrency, formatDate } from "@/lib/format";
import { truncate } from "@/lib/utils";
import { CommentList } from "@/components/social/comment-list";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  try {
    const { article } = await getReadableArticle(slug, { userId: null, permissions: [] });
    return {
      title: article.title,
      description: article.excerpt ?? truncate(article.title, 150),
      openGraph: {
        title: article.title,
        description: article.excerpt ?? undefined,
        images: article.coverImageUrl ? [article.coverImageUrl] : undefined,
        type: "article",
      },
    };
  } catch {
    return { title: "Article" };
  }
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
    permissions: session ? [...ROLE_PERMISSIONS[session.role]] : [],
  };

  let data: Awaited<ReturnType<typeof getReadableArticle>>;
  try {
    data = await getReadableArticle(slug, viewer);
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") notFound();
    throw error;
  }

  const { article, content, contentText, locked, accessReason } = data;
  const requiresSubscription = accessReason === "subscription_required";

  return (
    <article className="relative">
      <header className="relative isolate overflow-hidden border-b">
        <div className="aurora absolute inset-0 -z-10 opacity-70" aria-hidden="true" />
        <div className="grain absolute inset-0 -z-10" aria-hidden="true" />

        <div className="mx-auto max-w-3xl px-4 pb-14 pt-16 sm:px-6">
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
                  ? formatCurrency(article.priceCents, article.currencyCode, locale)
                  : t("common.subscribersOnly")}
              </Badge>
            )}
          </div>

          <h1 className="stage-in stage-2 mt-5 text-balance text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
            {article.title}
          </h1>

          {article.excerpt && (
            <p className="stage-in stage-3 mt-5 text-pretty text-lg leading-8 text-muted-foreground">
              {article.excerpt}
            </p>
          )}

          <div className="stage-in stage-4 mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 border-t pt-6">
            <div className="flex items-center gap-3">
              <Avatar
                src={article.author.avatarUrl}
                name={article.author.name ?? article.author.username}
              />
              <div>
                <p className="text-sm font-semibold">
                  {article.author.name ?? article.author.username}
                </p>
                <p className="text-xs text-muted-foreground">@{article.author.username}</p>
              </div>
            </div>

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

      {article.coverImageUrl && (
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={article.coverImageUrl}
            alt=""
            className="-mt-8 h-64 w-full rounded-xl border object-cover shadow-xl sm:h-80"
          />
        </div>
      )}

      <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
        {locked ? (
          <div className="space-y-8">
            <p className="text-pretty text-lg leading-8 text-muted-foreground">{contentText}</p>

            <div className="ink-card grain relative space-y-5 p-8 text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[hsl(var(--amber)/0.18)]">
                <Lock className="amber-text h-5 w-5" aria-hidden="true" />
              </span>
              <h2 className="text-xl font-semibold tracking-tight">
                {requiresSubscription ? t("common.subscribersOnly") : t("common.paid")}
              </h2>
              <p className="mx-auto max-w-md text-sm leading-7 text-muted-foreground">
                {article.access === "PAID"
                  ? formatCurrency(article.priceCents, article.currencyCode, locale)
                  : t("planFeatures.subscriberContent")}
              </p>
              <BuyButton
                targetType="ARTICLE"
                targetId={article.id}
                targetSlug={article.slug}
                priceCents={article.priceCents}
                currencyCode={article.currencyCode}
                access={article.access as "FREE" | "PAID" | "SUBSCRIBERS"}
                className="mx-auto"
              />
            </div>
          </div>
        ) : (
          <>
            <ArticleContent content={content} dropCap />

            <div className="mt-10 border-t pt-6">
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
                    <Badge variant="outline" className="border-[hsl(var(--teal)/0.4)]">
                      #{tag.name}
                    </Badge>
                  </Link>
                ))}
              </div>
            )}

            <div className="ink-card mt-12 flex flex-wrap items-center gap-4 p-6">
              <Avatar
                src={article.author.avatarUrl}
                name={article.author.name ?? article.author.username}
                size="lg"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs uppercase tracking-widest text-muted-foreground">
                  {t("common.by")}
                </p>
                <p className="text-lg font-semibold">
                  {article.author.name ?? article.author.username}
                </p>
                <p className="text-sm text-muted-foreground">@{article.author.username}</p>
              </div>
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

      <section id="comments" className="mx-auto max-w-3xl px-4 pb-14 sm:px-6">
        <CommentList targetType="ARTICLE" targetId={article.id} />
      </section>
    </article>
  );
}
