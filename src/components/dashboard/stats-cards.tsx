import { BookOpen, DollarSign, Eye, FileText, Users } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Card, CardContent } from "@/components/ui/card";
import { formatCompact, formatCurrency } from "@/lib/format";
import type { AuthorStats } from "@/server/analytics/author-analytics.service";

export interface StatsCardsProps {
  stats: AuthorStats;
  revenueCents: number;
  currencyCode: string;
  locale: string;
}

export async function StatsCards({ stats, revenueCents, currencyCode, locale }: StatsCardsProps) {
  const t = await getTranslations("dashboard");

  const cards = [
    {
      label: t("totalViews"),
      value: formatCompact(stats.totalViews, locale),
      icon: Eye,
      tone: "text-[hsl(var(--ink))] bg-[hsl(var(--ink)/0.12)]",
    },
    {
      label: t("followers"),
      value: formatCompact(stats.followerCount, locale),
      icon: Users,
      tone: "text-[hsl(var(--teal))] bg-[hsl(var(--teal)/0.14)]",
    },
    {
      label: t("published"),
      value: `${stats.articleCount + stats.bookCount}`,
      hint: `${stats.articleCount} · ${stats.bookCount}`,
      icon: BookOpen,
      tone: "text-[hsl(var(--amber))] bg-[hsl(var(--amber)/0.16)]",
    },
    {
      label: t("netRevenue"),
      value: formatCurrency(revenueCents, currencyCode, locale),
      icon: DollarSign,
      tone: "text-[hsl(var(--violet))] bg-[hsl(var(--violet)/0.14)]",
    },
  ];

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <Card key={card.label} className="ink-card ink-card-hover grain">
            <CardContent className="flex items-start justify-between gap-3 p-5">
              <div className="min-w-0">
                <p className="truncate text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {card.label}
                </p>
                <p className="mt-2 text-2xl font-bold tabular-nums">{card.value}</p>
                {card.hint && (
                  <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                    <FileText className="h-3 w-3" aria-hidden="true" />
                    {card.hint}
                  </p>
                )}
              </div>
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${card.tone}`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
