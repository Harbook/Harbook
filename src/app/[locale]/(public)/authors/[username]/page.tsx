import { Suspense } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { getPublicProfile } from "@/server/users/profile.service";
import { isAppError } from "@/server/core/errors";
import { buildPageMetadata } from "@/server/seo/metadata";
import { ContentJsonLd } from "@/components/seo/content-jsonld";
import { ProfileHeader } from "@/components/profile/profile-header";
import { ProfileStats } from "@/components/profile/profile-stats";
import { ProfileContent, normalizeProfileTab } from "@/components/profile/profile-content";
import { Skeleton } from "@/components/ui/skeleton";

type Search = Record<string, string | string[] | undefined>;

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * CHANGE (seo): the bio is the first description source; a real count-aware
 * sentence is the fallback instead of the site tagline. Canonical includes the
 * locale and hreflang pairs en/ar. No explicit `images` — the generated
 * opengraph-image / twitter-image files in this segment supply the social card.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; username: string }>;
}): Promise<Metadata> {
  const { locale, username } = await params;
  const t = await getTranslations({ locale, namespace: "seo" });

  try {
    const profile = await getPublicProfile(username);
    const displayName = profile.name ?? profile.username;

    return buildPageMetadata({
      locale,
      title: displayName,
      description: profile.bio,
      fallbackDescription: t("authorFallbackDesc", {
        defaultValue:
          "{name} publishes on Harbook — {articles} articles and {books} books. Follow and read their work.",
        name: displayName,
        articles: profile.stats.articles,
        books: profile.stats.books,
      }),
      path: `/authors/${username}`,
      type: "profile",
    });
  } catch {
    return buildPageMetadata({
      locale,
      title: `@${username}`,
      description: null,
      path: `/authors/${username}`,
      noIndex: true,
    });
  }
}

export default async function AuthorProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; username: string }>;
  searchParams: Promise<Search>;
}) {
  const { locale, username } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const tab = normalizeProfileTab(sp.tab);
  const page = Math.max(1, Number(single(sp.page) ?? 1) || 1);

  const store = await cookies();
  const token = store.get(ACCESS_TOKEN_COOKIE)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  const viewerId = session?.sub ?? null;

  let profile;
  try {
    profile = await getPublicProfile(username, viewerId ?? undefined);
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") notFound();
    throw error;
  }

  const isOwner = viewerId === profile.id;
  const tNav = await getTranslations({ locale, namespace: "nav" });
  const displayName = profile.name ?? profile.username;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6 sm:py-14">
      {/* CHANGE (seo-7): ProfilePage + Person — Google's author entity signal. */}
      <ContentJsonLd
        kind="profile"
        locale={locale}
        path={`/authors/${username}`}
        name={displayName}
        username={profile.username}
        bio={profile.bio}
        avatar={profile.avatarUrl}
        memberSince={profile.memberSince}
        stats={{
          followers: profile.stats.followers,
          posts: profile.stats.posts,
          articles: profile.stats.articles,
          books: profile.stats.books,
          likes: profile.stats.likes,
        }}
        breadcrumb={[
          { name: tNav("home"), path: "" },
          { name: tNav("authors"), path: "/authors" },
          { name: displayName, path: `/authors/${username}` },
        ]}
      />

      <ProfileHeader profile={profile} isOwner={isOwner} />
      <ProfileStats profile={profile} locale={locale} />
      <Suspense
        fallback={
          <div className="space-y-4">
            <Skeleton className="h-10 w-full" />
            <div className="grid gap-4 sm:grid-cols-2">
              {Array.from({ length: 4 }).map((_, index) => (
                <Skeleton key={index} className="h-32 w-full" />
              ))}
            </div>
          </div>
        }
      >
        <ProfileContent
          profile={profile}
          viewerId={viewerId}
          isOwner={isOwner}
          locale={locale}
          tab={tab}
          page={page}
        />
      </Suspense>
    </div>
  );
}
