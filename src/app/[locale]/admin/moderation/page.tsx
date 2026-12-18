"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { ArrowUpRight, Flag, Scale, ShieldAlert, ShieldOff, UserX } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api-client";
import { Badge, Card, CardContent } from "@/components/ui";
import { PageHeader } from "@/components/shared/page-header";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { cn } from "@/lib/utils";

interface ModerationStats {
  openReports: number;
  inReviewReports: number;
  openDmcaCases: number;
  suspendedUsers: number;
  bannedUsers: number;
  actionsLast7Days: number;
}

const TONE: Record<string, string> = {
  ink: "text-[hsl(var(--ink))] bg-[hsl(var(--ink)/0.12)]",
  amber: "text-[hsl(var(--amber))] bg-[hsl(var(--amber)/0.16)]",
  vermillion: "text-[hsl(var(--vermillion))] bg-[hsl(var(--vermillion)/0.12)]",
  violet: "text-[hsl(var(--violet))] bg-[hsl(var(--violet)/0.14)]",
  teal: "text-[hsl(var(--teal))] bg-[hsl(var(--teal)/0.14)]",
};

export default function ModerationPage() {
  const t = useTranslations("admin");

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin", "moderation", "stats"],
    queryFn: () =>
      api.get<{ stats: ModerationStats }>("/admin/moderation").then((payload) => payload.stats),
    refetchInterval: 60_000,
  });

  const cards = [
    {
      key: "reports",
      label: t("reports"),
      value: data?.openReports,
      href: "/admin/reports",
      icon: Flag,
      tone: "amber",
    },
    {
      key: "review",
      label: t("inReview"),
      value: data?.inReviewReports,
      href: "/admin/reports",
      icon: ShieldAlert,
      tone: "violet",
    },
    {
      key: "dmca",
      label: t("dmca"),
      value: data?.openDmcaCases,
      href: "/admin/dmca",
      icon: Scale,
      tone: "vermillion",
    },
    {
      key: "suspended",
      label: t("suspendedUsers"),
      value: data?.suspendedUsers,
      href: "/admin/users",
      icon: ShieldOff,
      tone: "ink",
    },
    {
      key: "banned",
      label: t("bannedUsers"),
      value: data?.bannedUsers,
      href: "/admin/users",
      icon: UserX,
      tone: "teal",
    },
  ] as const;

  return (
    <div className="space-y-6">
      <PageHeader title={t("moderation")} description={t("moderationHint")} />

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {cards.map((card) => {
              const Icon = card.icon;
              const count = card.value ?? 0;
              const urgent =
                count > 0 &&
                (card.key === "reports" || card.key === "review" || card.key === "dmca");

              return (
                <Link key={card.key} href={card.href} className="group">
                  <Card
                    className={cn(
                      "ink-card ink-card-hover grain h-full",
                      urgent && "border-[hsl(var(--amber)/0.5)]",
                    )}
                  >
                    <CardContent className="flex items-start justify-between gap-3 p-5">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium uppercase tracking-wider text-muted-foreground">
                          {card.label}
                        </p>
                        <p className="mt-2 text-3xl font-bold tabular-nums">{count}</p>
                        <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-primary opacity-0 transition-opacity group-hover:opacity-100">
                          {card.key === "suspended" || card.key === "banned"
                            ? t("view")
                            : t("review")}
                          <ArrowUpRight className="h-3 w-3 rtl:-scale-x-100" aria-hidden="true" />
                        </span>
                      </div>
                      <span
                        className={cn(
                          "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl",
                          TONE[card.tone],
                        )}
                      >
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </div>

          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-4 p-6">
              <div className="flex min-w-0 items-start gap-3">
                <ShieldAlert className="amber-text mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                <p className="max-w-2xl text-sm leading-7 text-muted-foreground">
                  {t("moderationNote")}
                </p>
              </div>
              <Badge variant="secondary" className="shrink-0 gap-1.5 px-3 py-1.5 tabular-nums">
                <span className="text-base font-bold">{data?.actionsLast7Days ?? 0}</span>
                {t("actionsLast7Days")}
              </Badge>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
