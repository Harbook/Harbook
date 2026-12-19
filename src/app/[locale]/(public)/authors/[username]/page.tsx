import { Suspense } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { getPublicProfile } from "@/server/users/profile.service";
import { isAppError } from "@/server/core/errors";
import { ProfileHeader } from "@/components/profile/profile-header";
import { ProfileStats } from "@/components/profile/profile-stats";
import { ProfileContent, normalizeProfileTab } from "@/components/profile/profile-content";
import { Skeleton } from "@/components/ui/skeleton";

type Search = Record<string, string | string[] | undefined>;

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; username: string }>;
}): Promise<Metadata> {
  const { username } = await params;

  try {
    const profile = await getPublicProfile(username);
    const title = profile.name ?? profile.username;
    const description = profile.bio ?? undefined;

    // No explicit `images`: the generated opengraph-image / twitter-image files
    // in this segment supply the social card. Declaring images here would
    // override them.
    return {
      title,
      description,
      alternates: { canonical: `/authors/${username}` },
      openGraph: {
        type: "profile",
        title,
        description,
        url: `/authors/${username}`,
      },
      twitter: {
        card: "summary_large_image",
        title,
        description,
      },
    };
  } catch {
    // Unknown author: keep neutral metadata; the page renders notFound().
    return { title: `@${username}`, robots: { index: false, follow: false } };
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

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6 sm:py-14">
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
