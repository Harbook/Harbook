"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { BookOpen, FileText, Inbox, Layers, Paperclip } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { formatRelativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { LoadingState } from "@/components/shared/loading-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { APPLICATION_STATUSES, type ApplicationStatusValue } from "@/config/collaboration";
import { useMyApplications } from "@/hooks/use-collaboration-applications";
import {
  APPLICATION_STATUS_STYLES,
  ApplicationStatusBadge,
} from "@/components/collaboration/application-status";

const FILTERS: Array<ApplicationStatusValue | "ALL"> = [
  "ALL",
  "DRAFT",
  "SUBMITTED",
  "UNDER_REVIEW",
  "CHANGES_REQUESTED",
  "ACCEPTED",
  "REJECTED",
];

export default function MyApplicationsPage() {
  const t = useTranslations("collaboration.applications");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const [filter, setFilter] = useState<ApplicationStatusValue | "ALL">("ALL");

  const list = useMyApplications(filter === "ALL" ? undefined : filter);
  const items = list.data?.items ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("myTitle")}
        description={t("mySubtitle")}
        actions={
          <Button asChild size="sm" variant="outline">
            <Link href="/opportunities">{t("browseOpportunities")}</Link>
          </Button>
        }
      />

      <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
        {FILTERS.map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setFilter(value)}
            className={cn(
              "shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors",
              filter === value
                ? "border-transparent bg-primary text-primary-foreground"
                : "bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            {value === "ALL" ? tCommon("viewAll") : t(`status.${value}`)}
          </button>
        ))}
      </div>

      {list.isLoading ? (
        <LoadingState />
      ) : list.isError ? (
        <ErrorState onRetry={() => void list.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title={t("empty")}
          description={t("emptyDesc")}
          action={
            <Button asChild>
              <Link href="/opportunities">{t("browseOpportunities")}</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {items.map((application) => {
            const style = APPLICATION_STATUS_STYLES[application.status];
            const Icon = application.workspace.targetType === "BOOK" ? BookOpen : FileText;
            const latest = application.proposals[0];
            return (
              <Link
                key={application.id}
                href={`/collaboration/applications/${application.id}`}
                className="group"
              >
                <Card className="ink-card-hover grain h-full overflow-hidden">
                  <div className={cn("h-1 bg-gradient-to-r to-transparent", style.glow)} />
                  <CardContent className="space-y-3 p-5">
                    <div className="flex items-start gap-3">
                      {application.workspace.project?.coverImageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={application.workspace.project.coverImageUrl}
                          alt=""
                          className="h-16 w-11 shrink-0 rounded-md object-cover shadow"
                        />
                      ) : (
                        <span className="aurora flex h-16 w-11 shrink-0 items-center justify-center rounded-md">
                          <Icon className="ink-text h-4 w-4" aria-hidden="true" />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold group-hover:text-primary">
                          {application.opportunity.title}
                        </p>
                        <p className="truncate text-[11px] text-muted-foreground">
                          {application.workspace.project?.title}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <ApplicationStatusBadge status={application.status} />
                          {application.role && (
                            <Badge variant="outline" className="text-[10px]">
                              {application.role.title}
                            </Badge>
                          )}
                        </div>
                      </div>
                    </div>

                    <p className="line-clamp-2 text-xs leading-6 text-muted-foreground">
                      {application.proposedContribution}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t pt-3 text-[11px] text-muted-foreground">
                      {latest && (
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Layers className="h-3 w-3" aria-hidden="true" />v{latest.version} ·{" "}
                          {latest.wordCount.toLocaleString(locale)}
                        </span>
                      )}
                      {application.counts.attachments > 0 && (
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Paperclip className="h-3 w-3" aria-hidden="true" />
                          {application.counts.attachments}
                        </span>
                      )}
                      <span className="ms-auto">
                        {formatRelativeTime(application.lastActivityAt, locale)}
                      </span>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
      <span className="sr-only">{APPLICATION_STATUSES.length}</span>
    </div>
  );
}
