import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BookOpen, FileText, PencilLine, Users } from "lucide-react";
import { Link, redirect } from "@/i18n/navigation";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { getMyProfile } from "@/server/users/user.service";
import { getPublicProfile } from "@/server/users/profile.service";
import { formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "profile" });
  return { title: t("title"), robots: { index: false, follow: false } };
}

export default async function MyProfilePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);

  const store = await cookies();
  const token = store.get(ACCESS_TOKEN_COOKIE)?.value;
  if (!token) {
    redirect({ href: "/login", locale });
    return null; // unreachable at runtime, but narrows `token` for TS
  }

  const payload = await verifyAccessToken(token);
  if (payload === null) {
    redirect({ href: "/login", locale });
    return null; // unreachable at runtime, but narrows `payload` for TS
  }

  const me = await getMyProfile(payload.sub);
  const profile = await getPublicProfile(me.username, me.id);
  const t = await getTranslations("profile");
  const tCommon = await getTranslations("common");

  const stats = [
    {
      icon: FileText,
      label: t("publishedArticles", { count: profile.stats.articles }),
      value: profile.stats.articles,
    },
    {
      icon: BookOpen,
      label: t("publishedBooks", { count: profile.stats.books }),
      value: profile.stats.books,
    },
    { icon: Users, label: tCommon("followers"), value: profile.stats.followers },
  ];

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <Card className="overflow-hidden">
        <div className="h-28 bg-gradient-to-r from-primary/25 via-primary/10 to-transparent" />
        <CardContent className="-mt-12 space-y-4 pb-6">
          <Avatar
            src={me.avatarUrl}
            name={me.name ?? me.username}
            size="xl"
            className="ring-4 ring-card"
          />

          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight">{me.name ?? me.username}</h1>
            <p className="text-sm text-muted-foreground">@{me.username}</p>
            <p className="text-xs text-muted-foreground">
              {t("memberSince", { date: formatDate(profile.memberSince, locale) })}
            </p>
          </div>

          {me.bio && <p className="max-w-prose text-sm leading-7">{me.bio}</p>}

          <div className="flex flex-wrap gap-2">
            {stats.map(({ icon: Icon, label, value }) => (
              <Badge key={label} variant="secondary" className="gap-1.5 px-3 py-1">
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="tabular-nums">{value}</span>
                <span className="font-normal text-muted-foreground">{label}</span>
              </Badge>
            ))}
            {!me.emailVerified && <Badge variant="warning">{tCommon("status")}</Badge>}
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            <Button asChild className="p-0">
              <Link
                href="/profile/edit"
                className="inline-flex h-10 items-center gap-2 px-4 text-sm font-medium text-primary-foreground"
              >
                <PencilLine className="h-4 w-4" aria-hidden="true" />
                {tCommon("edit")}
              </Link>
            </Button>
            <Link
              href={`/authors/${me.username}`}
              className="inline-flex h-10 items-center rounded-md border border-input px-4 text-sm font-medium hover:bg-accent"
            >
              {t("viewPublic")}
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
