"use client";

import { useTranslations } from "next-intl";
import { BookOpen, FileText, Users } from "lucide-react";
// import { Card, CardContent } from "@/components/ui";
import { Card, CardContent } from "@/components/ui/card";
import { formatCompact } from "@/lib/format";
import type { PublicProfile } from "@/types/user.types";

/** Static tone maps — never interpolate variables into Tailwind class names. */
const TONE_BG: Record<string, string> = {
  ink: "bg-[hsl(var(--ink)/0.12)]",
  teal: "bg-[hsl(var(--teal)/0.12)]",
  amber: "bg-[hsl(var(--amber)/0.16)]",
  violet: "bg-[hsl(var(--violet)/0.12)]",
  vermillion: "bg-[hsl(var(--vermillion)/0.12)]",
  lime: "bg-[hsl(var(--lime)/0.14)]",
};

const TONE_TEXT: Record<string, string> = {
  ink: "text-[hsl(var(--ink))]",
  teal: "text-[hsl(var(--teal))]",
  amber: "text-[hsl(var(--amber))]",
  violet: "text-[hsl(var(--violet))]",
  vermillion: "text-[hsl(var(--vermillion))]",
  lime: "text-[hsl(var(--lime))]",
};

export interface ProfileStatsProps {
  profile: PublicProfile;
  locale: string;
}

export function ProfileStats({ profile, locale }: ProfileStatsProps) {
  const t = useTranslations("profile");
  const tCommon = useTranslations("common");

  const stats = [
    {
      label: t("publishedArticles", { count: profile.stats.articles }),
      value: profile.stats.articles,
      icon: FileText,
      tone: "ink",
    },
    {
      label: t("publishedBooks", { count: profile.stats.books }),
      value: profile.stats.books,
      icon: BookOpen,
      tone: "teal",
    },
    {
      label: tCommon("followers"),
      value: profile.stats.followers,
      icon: Users,
      tone: "amber",
    },
    {
      label: tCommon("following"),
      value: profile.stats.following,
      icon: Users,
      tone: "violet",
    },
  ];

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {stats.map((stat) => {
        const Icon = stat.icon;
        return (
          <Card key={stat.label} className="ink-card-hover">
            <CardContent className="flex items-center gap-3 p-4">
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${TONE_BG[stat.tone] ?? TONE_BG.ink}`}
              >
                <Icon
                  className={`h-5 w-5 ${TONE_TEXT[stat.tone] ?? TONE_TEXT.ink}`}
                  aria-hidden="true"
                />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs uppercase tracking-wider text-muted-foreground">
                  {stat.label}
                </p>
                <p className="mt-0.5 text-lg font-bold tabular-nums">
                  {formatCompact(stat.value, locale)}
                </p>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
