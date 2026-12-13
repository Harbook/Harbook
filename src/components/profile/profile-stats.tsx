"use client";

import { useTranslations } from "next-intl";
import { BookOpen, Eye, FileText, Heart, MessageSquare, Users } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { formatCompact } from "@/lib/format";
import type { PublicProfile } from "@/types/user.types";

/** Static tone maps — never interpolate variables into Tailwind class names. */
const TONE_BG: Record<string, string> = {
  ink: "bg-[hsl(var(--ink)/0.12)]",
  teal: "bg-[hsl(var(--teal)/0.12)]",
  amber: "bg-[hsl(var(--amber)/0.16)]",
  violet: "bg-[hsl(var(--violet)/0.12)]",
};

const TONE_TEXT: Record<string, string> = {
  ink: "text-[hsl(var(--ink))]",
  teal: "text-[hsl(var(--teal))]",
  amber: "text-[hsl(var(--amber))]",
  violet: "text-[hsl(var(--violet))]",
};

export interface ProfileStatsProps {
  profile: PublicProfile;
  locale: string;
  /** Base path for the content tabs (public profile or dashboard profile). */
  basePath?: string;
}

export function ProfileStats({ profile, locale, basePath }: ProfileStatsProps) {
  const t = useTranslations("profile");
  const tCommon = useTranslations("common");
  const tNav = useTranslations("nav");

  // Follower lists only exist under the public author route.
  const publicPath = `/authors/${profile.username}`;
  const tabBase = basePath ?? publicPath;
  const { stats } = profile;

  const cards = [
    {
      key: "articles",
      label: tNav("articles"),
      value: stats.articles,
      icon: FileText,
      tone: "ink",
      href: tabBase,
    },
    {
      key: "books",
      label: tNav("books"),
      value: stats.books,
      icon: BookOpen,
      tone: "teal",
      href: `${tabBase}?tab=books`,
    },
    {
      key: "posts",
      label: t("posts"),
      value: stats.posts,
      icon: MessageSquare,
      tone: "violet",
      href: `${tabBase}?tab=posts`,
    },
    {
      key: "followers",
      label: tCommon("followers"),
      value: stats.followers,
      icon: Users,
      tone: "amber",
      href: `${publicPath}/followers`,
    },
  ];

  const reach = [
    { key: "likes", label: t("totalLikes"), value: stats.likes, icon: Heart },
    { key: "views", label: t("totalViews"), value: stats.views, icon: Eye },
    { key: "comments", label: t("totalComments"), value: stats.comments, icon: MessageSquare },
  ];

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link key={card.key} href={card.href} className="group">
              <Card className="ink-card-hover h-full">
                <CardContent className="flex items-center gap-3 p-4">
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${TONE_BG[card.tone]}`}
                  >
                    <Icon className={`h-5 w-5 ${TONE_TEXT[card.tone]}`} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs uppercase tracking-wider text-muted-foreground">
                      {card.label}
                    </p>
                    <p className="mt-0.5 text-lg font-bold tabular-nums">
                      {formatCompact(card.value, locale)}
                    </p>
                  </div>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg border bg-muted/30 px-4 py-3 text-xs">
        {reach.map((item) => {
          const Icon = item.icon;
          return (
            <span key={item.key} className="inline-flex items-center gap-1.5">
              <Icon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
              <span className="font-semibold tabular-nums">
                {formatCompact(item.value, locale)}
              </span>
              <span className="text-muted-foreground">{item.label}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}
