import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChevronLeft, UserPlus } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { getPublicProfile } from "@/server/users/profile.service";
import { listFollowing } from "@/server/social/follow.service";
import { FollowList } from "@/components/profile/follow-list";
import { isAppError } from "@/server/core/errors";

type Search = Record<string, string | string[] | undefined>;

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; username: string }>;
}): Promise<Metadata> {
  const { locale, username } = await params;
  const t = await getTranslations({ locale, namespace: "social" });
  return {
    title: `${t("followingList")} · @${username}`,
    robots: { index: false, follow: true },
  };
}

export default async function AuthorFollowingPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; username: string }>;
  searchParams: Promise<Search>;
}) {
  const { locale, username } = await params;
  setRequestLocale(locale);

  const sp = await searchParams;
  const page = Math.max(1, Number(single(sp.page) ?? 1) || 1);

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

  const following = await listFollowing(profile.id, { page, pageSize: 20 });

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
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[hsl(var(--amber)/0.16)]">
          <UserPlus className="amber-text h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t("social.followingList")}</h1>
          <p className="text-sm text-muted-foreground">@{username}</p>
        </div>
      </header>

      <FollowList
        items={following.items}
        total={following.meta.total}
        page={following.meta.page}
        totalPages={following.meta.totalPages}
        basePath={`/authors/${username}/following`}
        locale={locale}
        emptyTitle={t("social.noFollowing")}
        emptyDescription={t("social.noFollowingDesc")}
        previousLabel={t("common.previous")}
        nextLabel={t("common.next")}
      />
    </div>
  );
}
