"use client";

import { useLocale, useTranslations } from "next-intl";
import { BookOpen, CalendarClock, FileText, Sparkles, Users, X } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/format";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { OpportunityCardData } from "@/hooks/use-collaboration-opportunities";

export interface OpportunityCardProps {
  opportunity: OpportunityCardData;
  onDismiss?(id: string): void;
}

/** Feed card for a project actively looking for contributors. */
export function OpportunityCard({ opportunity, onDismiss }: OpportunityCardProps) {
  const t = useTranslations("collaboration.opportunities");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const Icon = opportunity.targetType === "BOOK" ? BookOpen : FileText;
  const detailHref = `/opportunities/${opportunity.id}`;

  return (
    <Card className="ink-card grain overflow-hidden border-[hsl(var(--teal)/0.4)]">
      <div className="h-1.5 bg-gradient-to-r from-[hsl(var(--teal))] via-[hsl(var(--ink))] to-[hsl(var(--amber))]" />
      <CardContent className="space-y-4 p-5">
        <div className="flex items-start justify-between gap-3">
          <Badge className="gap-1 bg-[hsl(var(--teal))] text-[10px] text-white">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            {t("openBadge")}
          </Badge>
          {onDismiss && (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              aria-label={t("dismiss")}
              onClick={() => onDismiss(opportunity.id)}
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          )}
        </div>

        <div className="flex gap-4">
          <Link href={detailHref} className="shrink-0" tabIndex={-1} aria-hidden="true">
            {opportunity.project?.coverImageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={opportunity.project.coverImageUrl}
                alt=""
                className="h-24 w-16 rounded-md object-cover shadow-md"
              />
            ) : (
              <span className="aurora flex h-24 w-16 items-center justify-center rounded-md">
                <Icon className="ink-text h-6 w-6" aria-hidden="true" />
              </span>
            )}
          </Link>
          <div className="min-w-0 flex-1 space-y-1">
            <Link href={detailHref}>
              <h3 className="line-clamp-2 font-semibold leading-snug hover:text-primary">
                {opportunity.title}
              </h3>
            </Link>
            <p className="line-clamp-2 text-xs leading-6 text-muted-foreground">
              {opportunity.summary}
            </p>
            <Link
              href={`/authors/${opportunity.owner.username}`}
              className="inline-flex items-center gap-2 pt-1"
            >
              <Avatar
                src={opportunity.owner.avatarUrl}
                name={opportunity.owner.name ?? opportunity.owner.username}
                size="xs"
              />
              <span className="truncate text-[11px] text-muted-foreground">
                {opportunity.owner.name ?? opportunity.owner.username}
              </span>
            </Link>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {opportunity.roles.slice(0, 4).map((role) => (
            <Badge key={role.id} variant="outline" className="text-[10px]">
              {role.title}
              {role.chapter && ` · ${role.chapter.title}`}
            </Badge>
          ))}
          {opportunity.roles.length > 4 && (
            <Badge variant="secondary" className="text-[10px]">
              +{opportunity.roles.length - 4}
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t pt-3 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            {t("contributors", { count: opportunity.memberCount })}
          </span>
          <span className="teal-text tabular-nums">
            {t("openSlots", { count: opportunity.openSlots })}
          </span>
          {opportunity.deadline && (
            <span className="inline-flex items-center gap-1">
              <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
              {formatDate(opportunity.deadline, locale)}
            </span>
          )}
          <div className="ms-auto flex -space-x-2 rtl:space-x-reverse">
            {opportunity.contributors.slice(0, 4).map((person) => (
              <Avatar
                key={person.id}
                src={person.avatarUrl}
                name={person.name ?? person.username}
                size="xs"
                className="ring-2 ring-card"
              />
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" className="flex-1">
            <Link href={detailHref}>{t("viewAndApply")}</Link>
          </Button>
          {opportunity.project && (
            <Button asChild size="sm" variant="outline">
              <Link
                href={
                  opportunity.targetType === "BOOK"
                    ? `/books/${opportunity.project.slug}`
                    : `/articles/${opportunity.project.slug}`
                }
              >
                {tCommon("preview")}
              </Link>
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
