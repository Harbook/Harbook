import { getTranslations } from "next-intl/server";
import { ClipboardList, GitPullRequest, Mail, Users } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export interface CollaborationSummaryData {
  owned: number;
  contributing: number;
  invitations: number;
  assignments: number;
  reviewRequests: number;
  myRequests: number;
  hasActivity: boolean;
}

/** Compact collaboration entry point on the member dashboard. */
export async function CollaborationSummary({ summary }: { summary: CollaborationSummaryData }) {
  if (!summary.hasActivity) return null;
  const t = await getTranslations("collaboration.dashboard");

  const cards = [
    {
      key: "projects",
      label: t("projects"),
      value: summary.owned + summary.contributing,
      icon: Users,
      href: "/collaboration",
    },
    {
      key: "invitations",
      label: t("invitations"),
      value: summary.invitations,
      icon: Mail,
      href: "/collaboration",
    },
    {
      key: "assignments",
      label: t("assignments"),
      value: summary.assignments,
      icon: ClipboardList,
      href: "/collaboration",
    },
    {
      key: "reviews",
      label: t("reviews"),
      value: summary.reviewRequests,
      icon: GitPullRequest,
      href: "/collaboration",
    },
  ];

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight">{t("title")}</h2>
        <Link href="/collaboration" className="text-sm font-medium text-primary hover:underline">
          {t("open")}
        </Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link key={card.key} href={card.href} className="group">
              <Card className="ink-card-hover h-full">
                <CardContent className="flex items-center gap-3 p-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[hsl(var(--teal)/0.12)]">
                    <Icon className="teal-text h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs uppercase tracking-wider text-muted-foreground">
                      {card.label}
                    </p>
                    <p className="text-lg font-bold tabular-nums">{card.value}</p>
                  </div>
                  {card.value > 0 && card.key !== "projects" && (
                    <Badge variant="warning" className="tabular-nums">
                      {card.value}
                    </Badge>
                  )}
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
