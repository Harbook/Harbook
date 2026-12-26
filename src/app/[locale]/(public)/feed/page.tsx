import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Rss, Sparkles, TrendingUp } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { prisma } from "@/server/database/prisma";
import { buildPageMetadata } from "@/server/seo/metadata";
import { PostCard } from "@/components/social";
import { EmptyState } from "@/components/shared/empty-state";
import { formatCompact } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";

/**
 * CHANGE (seo): this page had NO canonical and reused /posts' description key.
 * It now describes the fresher, trending angle with real numbers (posts published
 * in the last 7 days + active publishing accounts), so the two timelines are
 * distinct listings instead of duplicates.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "seo" });
  const tSocial = await getTranslations({ locale, namespace: "social" });

  const since = new Date(Date.now() - 7 * 86_400_000);
  const [recent, authors] = await Promise.all([
    prisma.post.count({
      where: { visibility: "PUBLIC", deletedAt: null, publishedAt: { gte: since } },
    }),
    prisma.user.count({
      where: {
        status: "ACTIVE",
        posts: { some: { visibility: "PUBLIC", deletedAt: null } },
      },
    }),
  ]);

  return buildPageMetadata({
    locale,
    title: tSocial("feed"),
    description: t("feedDesc", {
      defaultValue:
        "Harbook public feed — {recent} posts published in the last week by {authors} active writers. Discover what is trending now.",
      recent,
      authors,
    }),
    path: "/feed",
  });
}

export default async function PublicFeedPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations();
  const store = await cookies();
  const token = store.get(ACCESS_TOKEN_COOKIE)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  const viewerId = session?.sub ?? null;

  const rows = await prisma.post.findMany({
    where: { visibility: "PUBLIC", deletedAt: null },
    take: 25,
    orderBy: { publishedAt: "desc" },
    include: {
      author: { select: { id: true, username: true, name: true, avatarUrl: true } },
      article: { select: { id: true, slug: true, title: true } },
      book: { select: { id: true, slug: true, title: true } },
    },
  });

  // Resolve "viewer liked" via the polymorphic Like table (no include needed).
  let likedPostIds = new Set<string>();
  if (viewerId && rows.length > 0) {
    const postIds = rows.map((r) => r.id);
    const likes = await prisma.like.findMany({
      where: { userId: viewerId, targetType: "POST", targetId: { in: postIds } },
      select: { targetId: true },
    });
    likedPostIds = new Set(likes.map((l) => l.targetId));
  }

  const posts = rows.map((row) => ({
    id: row.id,
    body: row.body,
    media: Array.isArray(row.media) ? row.media : [],
    visibility: row.visibility as string,
    likeCount: row.likeCount,
    commentCount: row.commentCount,
    shareCount: row.shareCount,
    publishedAt: row.publishedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    author: row.author,
    article: row.article,
    book: row.book,
    viewerLiked: likedPostIds.has(row.id),
  }));

  const activeAuthors = await prisma.user.findMany({
    where: { status: "ACTIVE", posts: { some: { visibility: "PUBLIC", deletedAt: null } } },
    take: 6,
    orderBy: { followers: { _count: "desc" } },
    select: {
      id: true,
      username: true,
      name: true,
      avatarUrl: true,
      _count: { select: { followers: true, posts: true } },
    },
  });

  return (
    <div className="mx-auto max-w-[1100px] space-y-8 px-4 py-14 sm:px-6">
      <header className="relative isolate overflow-hidden rounded-xl border">
        <div className="aurora absolute inset-0 -z-10 opacity-70" aria-hidden="true" />
        <div className="grain absolute inset-0 -z-10" aria-hidden="true" />

        <div className="space-y-4 p-6 sm:p-10">
          <Badge
            variant="outline"
            className="gap-1.5 border-[hsl(var(--ink)/0.35)] bg-card/70 backdrop-blur"
          >
            <Sparkles className="amber-text h-3 w-3" aria-hidden="true" />
            {t("social.publicTimeline")}
          </Badge>
          <h1 className="text-balance text-4xl font-bold tracking-tight sm:text-5xl">
            {t("social.feed")}
          </h1>
          <p className="max-w-2xl text-pretty leading-8 text-muted-foreground">
            {t("social.publicFeedDesc")}
          </p>

          <div className="flex flex-wrap gap-2 pt-1">
            {session ? (
              <Link
                href="/dashboard/feed"
                className="inline-flex h-10 items-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground"
              >
                {t("social.myFeed")}
              </Link>
            ) : (
              <Link
                href="/register"
                className="inline-flex h-10 items-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground"
              >
                {t("nav.register")}
              </Link>
            )}
            <Link
              href="/explore"
              className="inline-flex h-10 items-center rounded-lg border bg-card/70 px-5 text-sm font-semibold backdrop-blur transition-colors hover:bg-accent"
            >
              {t("nav.explore")}
            </Link>
          </div>
        </div>
      </header>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="space-y-4">
          {posts.length === 0 ? (
            <EmptyState
              icon={Rss}
              title={t("social.emptyPublicFeed")}
              description={t("social.emptyPublicFeedDesc")}
              action={
                <Link href="/explore">
                  <span className="inline-flex h-10 items-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground">
                    {t("nav.explore")}
                  </span>
                </Link>
              }
            />
          ) : (
            posts.map((post) => <PostCard key={post.id} post={post} />)
          )}
        </div>

        <aside className="space-y-3 lg:sticky lg:top-24 lg:self-start">
          <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            <TrendingUp className="teal-text h-3.5 w-3.5" aria-hidden="true" />
            {t("social.activeAuthors")}
          </h2>

          {activeAuthors.length === 0 ? (
            <Card>
              <CardContent className="p-5 text-xs text-muted-foreground">
                {t("social.emptyPublicFeedDesc")}
              </CardContent>
            </Card>
          ) : (
            activeAuthors.map((author) => (
              <Link key={author.id} href={`/authors/${author.username}`}>
                <Card className="ink-card-hover">
                  <CardContent className="flex items-center gap-3 p-3">
                    <Avatar
                      src={author.avatarUrl}
                      name={author.name ?? author.username}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {author.name ?? author.username}
                      </p>
                      <p className="text-[11px] tabular-nums text-muted-foreground">
                        {formatCompact(author._count.followers, locale)} {t("common.followers")} ·{" "}
                        {author._count.posts} {t("social.postsCount")}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))
          )}
        </aside>
      </div>
    </div>
  );
}
