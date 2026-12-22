"use client";

import { useLocale, useTranslations } from "next-intl";
import { BookOpen, DollarSign, Eye, Heart, MessageSquare, Users } from "lucide-react";
// import { Badge, Card, CardContent, Skeleton } from "@/components/ui";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";

import { formatCompact, formatCurrency } from "@/lib/format";

/**
 * Static tone classes. Tailwind can only generate CSS for class names it can
 * see at build time — interpolating a variable into `bg-[hsl(var(--${x}))]`
 * produces invalid CSS and breaks the whole stylesheet.
 */
const TONE_BG: Record<string, string> = {
  ink: "bg-[hsl(var(--ink)/0.12)]",
  teal: "bg-[hsl(var(--teal)/0.12)]",
  amber: "bg-[hsl(var(--amber)/0.16)]",
  vermillion: "bg-[hsl(var(--vermillion)/0.12)]",
  violet: "bg-[hsl(var(--violet)/0.12)]",
  lime: "bg-[hsl(var(--lime)/0.14)]",
};

const TONE_TEXT: Record<string, string> = {
  ink: "text-[hsl(var(--ink))]",
  teal: "text-[hsl(var(--teal))]",
  amber: "text-[hsl(var(--amber))]",
  vermillion: "text-[hsl(var(--vermillion))]",
  violet: "text-[hsl(var(--violet))]",
  lime: "text-[hsl(var(--lime))]",
};

export interface PublicationStatsProps {
  stats: {
    viewCount: number;
    likeCount: number;
    commentCount: number;
    ordersCount: number;
    revenueCents: number;
    subscribersGranted: number;
    currencyCode: string;
    bookmarkCount?: number;
    ratingAvg?: number;
    ratingCount?: number;
  };
  loading?: boolean;
}

export function PublicationStats({ stats, loading = false }: PublicationStatsProps) {
  const t = useTranslations("dashboard.publication");
  const locale = useLocale();

  const cards = [
    { label: t("views"), value: formatCompact(stats.viewCount, locale), icon: Eye, tone: "ink" },
    {
      label: t("likes"),
      value: formatCompact(stats.likeCount, locale),
      icon: Heart,
      tone: "vermillion",
    },
    {
      label: t("comments"),
      value: formatCompact(stats.commentCount, locale),
      icon: MessageSquare,
      tone: "teal",
    },
    {
      label: t("orders"),
      value: stats.ordersCount.toLocaleString(locale),
      icon: BookOpen,
      tone: "amber",
    },
    {
      label: t("revenue"),
      value: formatCurrency(stats.revenueCents, stats.currencyCode, locale),
      icon: DollarSign,
      tone: "teal",
    },
    {
      label: t("subscribers"),
      value: formatCompact(stats.subscribersGranted, locale),
      icon: Users,
      tone: "violet",
    },
  ];

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <Card key={card.label}>
            <CardContent className="flex items-center gap-3 p-4">
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${TONE_BG[card.tone] ?? TONE_BG.ink}`}
              >
                <Icon
                  className={`h-5 w-5 ${TONE_TEXT[card.tone] ?? TONE_TEXT.ink}`}
                  aria-hidden="true"
                />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs uppercase tracking-wider text-muted-foreground">
                  {card.label}
                </p>
                {loading ? (
                  <Skeleton className="mt-1 h-6 w-20" />
                ) : (
                  <p className="mt-0.5 text-lg font-bold tabular-nums">{card.value}</p>
                )}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

export function RatingBadge({ avg, count }: { avg: number; count: number }) {
  const locale = useLocale();
  if (count === 0) return null;
  return (
    <Badge variant="outline" className="gap-1 text-xs tabular-nums">
      <span className="amber-text">★</span>
      {avg.toFixed(1)} ({count.toLocaleString(locale)})
    </Badge>
  );
}
