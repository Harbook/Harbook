import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BookOpen, Calendar, FileText, Heart, Users } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { ROLE_PERMISSIONS } from "@/config/permissions";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { getPublicProfile } from "@/server/users/profile.service";
import { listArticles } from "@/server/content/content.service";
import { isAppError } from "@/server/core/errors";
// import { Avatar, Badge, Card, CardContent } from "@/components/ui";
import { ArticleCard, type ArticleCardData } from "@/components/articles/article-card";
// import { FollowButton } from "@/components/social";
import { formatDate } from "@/lib/format";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { FollowButton } from "@/components/social/follow-button";

export default async function AuthorProfilePage({
  params,
}: {
  params: Promise<{ locale: string; username: string }>;
}) {
  const { locale, username } = await params;
  setRequestLocale(locale);

  const t = await getTranslations();
  const store = await cookies();
  const token = store.get(ACCESS_TOKEN_COOKIE)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  const viewer = {
    userId: session?.sub ?? null,
    permissions: session ? [...ROLE_PERMISSIONS[session.role]] : [],
  };

  let profile;
  try {
    profile = await getPublicProfile(username, viewer.userId ?? undefined);
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") notFound();
    throw error;
  }

  const articlesResult = await listArticles(
    {
      page: 1,
      pageSize: 12,
      sort: "recent",
      order: "desc",
      authorId: profile.id,
    },
    viewer,
  );

  return (
    <div className="mx-auto max-w-5xl space-y-10 px-4 py-14 sm:px-6">
      <Card className="ink-card grain overflow-hidden">
        {profile.coverUrl && (
          <div
            className="h-48 w-full bg-cover bg-center"
            style={{ backgroundImage: `url(${profile.coverUrl})` }}
          />
        )}
        <CardContent className="relative space-y-5 p-6 sm:p-8">
          <div className="-mt-16 flex flex-col items-start gap-4 sm:flex-row sm:items-end">
            <Avatar
              src={profile.avatarUrl}
              name={profile.name ?? profile.username}
              size="xl"
              className="ring-4 ring-card"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <h1 className="text-balance text-2xl font-bold tracking-tight sm:text-3xl">
                {profile.name ?? profile.username}
              </h1>
              <p className="text-sm text-muted-foreground">@{profile.username}</p>
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                {t("profile.memberSince", { date: formatDate(profile.memberSince, locale) })}
              </p>
            </div>
            <FollowButton
              userId={profile.id}
              initialFollowing={profile.isFollowing}
              size="md"
            />
          </div>

          {profile.bio && <p className="text-pretty text-sm leading-7">{profile.bio}</p>}

          <div className="flex flex-wrap gap-3 border-t pt-5">
            <Badge variant="outline" className="gap-1.5">
              <FileText className="h-3 w-3" aria-hidden="true" />
              {t("profile.publishedArticles", { count: profile.stats.articles })}
            </Badge>
            <Badge variant="outline" className="gap-1.5">
              <BookOpen className="h-3 w-3" aria-hidden="true" />
              {t("profile.publishedBooks", { count: profile.stats.books })}
            </Badge>
            <Badge variant="outline" className="gap-1.5">
              <Users className="h-3 w-3" aria-hidden="true" />
              {profile.stats.followers.toLocaleString(locale)} {t("common.followers")}
            </Badge>
            <Badge variant="outline" className="gap-1.5">
              <Heart className="h-3 w-3" aria-hidden="true" />
              {profile.stats.following.toLocaleString(locale)} {t("common.following")}
            </Badge>
          </div>
        </CardContent>
      </Card>

      <section className="space-y-5">
        <div className="flex items-end justify-between gap-3">
          <h2 className="text-xl font-semibold tracking-tight">{t("nav.articles")}</h2>
          {articlesResult.meta.total > articlesResult.items.length && (
            <Link
              href={`/articles?authorId=${profile.id}`}
              className="text-sm font-medium text-primary hover:underline"
            >
              {t("common.viewAll")}
            </Link>
          )}
        </div>

        {articlesResult.items.length === 0 ? (
          <Card>
            <CardContent className="p-10 text-center text-sm text-muted-foreground">
              {t("authors.noArticles")}
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2">
            {articlesResult.items.map((article) => (
              <ArticleCard
                key={article.id}
                article={article as unknown as ArticleCardData}
                locale={locale}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}