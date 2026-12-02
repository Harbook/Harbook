import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChevronLeft, Users } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { getPublicProfile } from "@/server/users/profile.service";
import { listFollowers } from "@/server/social/follow.service";
// import { Avatar, Card, CardContent } from "@/components/ui";
// import { FollowButton } from "@/components/social";
import { EmptyState } from "@/components/shared/empty-state";
import { isAppError } from "@/server/core/errors";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { FollowButton } from "@/components/social/follow-button";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; username: string }>;
}): Promise<Metadata> {
  const { locale, username } = await params;
  const t = await getTranslations({ locale, namespace: "social" });
  return { title: `${t("followersList")} · @${username}` };
}

export default async function AuthorFollowersPage({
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

  let profile;
  try {
    profile = await getPublicProfile(username, session?.sub ?? undefined);
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") notFound();
    throw error;
  }

  const followers = await listFollowers(profile.id, { page: 1, pageSize: 50 });

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-14 sm:px-6">
      <Link
        href={`/authors/${username}`}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {profile.name ?? profile.username}
      </Link>

      <header className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[hsl(var(--teal)/0.14)]">
          <Users className="h-5 w-5 teal-text" aria-hidden="true" />
        </span>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t("social.followersList")}</h1>
          <p className="text-sm text-muted-foreground">@{username}</p>
        </div>
      </header>

      {followers.items.length === 0 ? (
        <EmptyState
          icon={Users}
          title={t("social.noFollowers")}
          description={t("social.noFollowersDesc")}
        />
      ) : (
        <ul className="space-y-3">
          {followers.items.map((follower) => (
            <li key={follower.id}>
              <Card className="ink-card-hover">
                <CardContent className="flex items-center gap-3 p-4">
                  <Link href={`/authors/${follower.username}`}>
                    <Avatar
                      src={follower.avatarUrl}
                      name={follower.name ?? follower.username}
                      size="md"
                    />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/authors/${follower.username}`}
                      className="block truncate font-medium hover:text-primary"
                    >
                      {follower.name ?? follower.username}
                    </Link>
                    <p className="truncate text-xs text-muted-foreground">@{follower.username}</p>
                  </div>
                  <FollowButton
                    userId={follower.userId}
                    size="sm"
                    variant="outline"
                  />
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}