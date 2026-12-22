import { Suspense } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AlertTriangle, ExternalLink, Plus } from "lucide-react";
import { Link, redirect } from "@/i18n/navigation";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { getMyProfile } from "@/server/users/user.service";
import { getPublicProfile } from "@/server/users/profile.service";
import { ProfileHeader } from "@/components/profile/profile-header";
import { ProfileStats } from "@/components/profile/profile-stats";
import { ProfileContent, normalizeProfileTab } from "@/components/profile/profile-content";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

type Search = Record<string, string | string[] | undefined>;

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "profile" });
  return { title: t("title"), robots: { index: false, follow: false } };
}

export default async function MyProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Search>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const sp = await searchParams;
  const tab = normalizeProfileTab(sp.tab);
  const page = Math.max(1, Number(single(sp.page) ?? 1) || 1);

  const store = await cookies();
  const token = store.get(ACCESS_TOKEN_COOKIE)?.value;
  if (!token) {
    redirect({ href: "/login", locale });
    return null; // unreachable at runtime, narrows `token` for TS
  }

  const payload = await verifyAccessToken(token);
  if (payload === null) {
    redirect({ href: "/login", locale });
    return null; // unreachable at runtime, narrows `payload` for TS
  }

  const me = await getMyProfile(payload.sub);
  const profile = await getPublicProfile(me.username, me.id);

  const t = await getTranslations("profile");
  const tEditor = await getTranslations("editor");

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      {!me.emailVerified && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-[hsl(var(--amber)/0.4)] bg-[hsl(var(--amber)/0.1)] px-4 py-3 text-sm"
        >
          <AlertTriangle className="amber-text mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t("emailNotVerified")}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline">
            <Link href={`/authors/${me.username}`}>
              <ExternalLink className="me-1.5 h-4 w-4" aria-hidden="true" />
              {t("viewPublic")}
            </Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/editor">
              <Plus className="me-1.5 h-4 w-4" aria-hidden="true" />
              {tEditor("newDraft")}
            </Link>
          </Button>
        </div>
      </div>

      <ProfileHeader profile={profile} isOwner />
      <ProfileStats profile={profile} locale={locale} basePath="/profile" />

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
          viewerId={me.id}
          isOwner
          locale={locale}
          tab={tab}
          page={page}
          basePath="/profile"
        />
      </Suspense>
    </div>
  );
}
