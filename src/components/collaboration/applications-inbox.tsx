"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ExternalLink, Inbox, Layers, Paperclip } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { formatBytes, formatRelativeTime } from "@/lib/format";
import { ArticleContent } from "@/components/articles/article-content";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  ApplicationStatusBadge,
  ApplicationTimeline,
} from "@/components/collaboration/application-status";
import { useApplicationInbox, useInboxApplication } from "@/hooks/use-collaboration-applications";

export interface ApplicationsInboxProps {
  workspaceId: string;
}

export function ApplicationsInbox({ workspaceId }: ApplicationsInboxProps) {
  const t = useTranslations("collaboration.applications");
  const locale = useLocale();
  const [openId, setOpenId] = useState<string | null>(null);

  const inbox = useApplicationInbox(workspaceId);
  const detail = useInboxApplication(workspaceId, openId);

  if (inbox.isLoading) return <LoadingState />;
  if (inbox.isError) return <ErrorState onRetry={() => void inbox.refetch()} />;
  const items = inbox.data?.applications ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight">
          {t("inboxTitle")}{" "}
          <span className="text-sm tabular-nums text-muted-foreground">({items.length})</span>
        </h2>
        <Badge variant="outline" className="text-[10px]">
          {t("reviewComingSoon")}
        </Badge>
      </div>

      {items.length === 0 ? (
        <EmptyState icon={Inbox} title={t("inboxEmpty")} description={t("inboxEmptyDesc")} />
      ) : (
        <ul className="space-y-2">
          {items.map((application) => (
            <li key={application.id}>
              <Card className="ink-card-hover">
                <CardContent className="flex flex-wrap items-center gap-3 p-4">
                  <Avatar
                    src={application.applicant.avatarUrl}
                    name={application.applicant.name ?? application.applicant.username}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {application.applicant.name ?? application.applicant.username}
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {application.role?.title ?? "—"} ·{" "}
                      {formatRelativeTime(application.lastActivityAt, locale)}
                    </p>
                  </div>
                  {application.latestProposal && (
                    <Badge variant="outline" className="gap-1 text-[10px] tabular-nums">
                      <Layers className="h-3 w-3" aria-hidden="true" />v
                      {application.latestProposal.version} · {application.latestProposal.wordCount}
                    </Badge>
                  )}
                  {application.counts.attachments > 0 && (
                    <Badge variant="secondary" className="gap-1 text-[10px] tabular-nums">
                      <Paperclip className="h-3 w-3" aria-hidden="true" />
                      {application.counts.attachments}
                    </Badge>
                  )}
                  <ApplicationStatusBadge status={application.status} />
                  <Button size="sm" variant="outline" onClick={() => setOpenId(application.id)}>
                    {t("inspect")}
                  </Button>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={openId !== null} onOpenChange={(open) => !open && setOpenId(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              {detail.data?.applicant.name ?? detail.data?.applicant.username ?? t("inspect")}
              {detail.data && <ApplicationStatusBadge status={detail.data.status} />}
            </DialogTitle>
          </DialogHeader>
          {detail.isLoading ? (
            <LoadingState />
          ) : detail.isError ? (
            <ErrorState onRetry={() => void detail.refetch()} />
          ) : detail.data ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/20 p-3">
                <Avatar
                  src={detail.data.applicant.avatarUrl}
                  name={detail.data.applicant.name ?? detail.data.applicant.username}
                  size="sm"
                />
                <div className="min-w-0 flex-1 text-xs">
                  <p className="font-medium">@{detail.data.applicant.username}</p>
                  <p className="tabular-nums text-muted-foreground">
                    {detail.data.applicantPortfolio.articles} {t("portfolioArticles")} ·{" "}
                    {detail.data.applicantPortfolio.books} {t("portfolioBooks")}
                  </p>
                </div>
                <Button asChild size="sm" variant="outline">
                  <Link href={`/authors/${detail.data.applicant.username}`}>
                    <ExternalLink className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    {t("viewProfile")}
                  </Link>
                </Button>
              </div>

              <div className="space-y-2 text-sm leading-7">
                <p className="whitespace-pre-wrap">{detail.data.message}</p>
                <p className="whitespace-pre-wrap text-muted-foreground">
                  {detail.data.proposedContribution}
                </p>
                {detail.data.experience && (
                  <p className="whitespace-pre-wrap text-xs text-muted-foreground">
                    {detail.data.experience}
                  </p>
                )}
              </div>

              {detail.data.proposals.map((proposal) => (
                <div key={proposal.id} className="space-y-2 rounded-lg border p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">{proposal.title}</span>
                    <Badge variant="outline" className="text-[10px] tabular-nums">
                      v{proposal.version}
                    </Badge>
                    <span className="ms-auto text-[11px] tabular-nums text-muted-foreground">
                      {proposal.wordCount.toLocaleString(locale)}
                    </span>
                  </div>
                  <div className="content-prose max-h-[40vh] overflow-y-auto">
                    <ArticleContent content={proposal.content} />
                  </div>
                </div>
              ))}

              {detail.data.attachments.length > 0 && (
                <ul className="space-y-1 border-t pt-3">
                  {detail.data.attachments.map((attachment) => (
                    <li key={attachment.id} className="flex items-center gap-2 text-xs">
                      <a
                        href={attachment.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-w-0 flex-1 truncate text-primary hover:underline"
                      >
                        {attachment.label ?? attachment.url.split("/").pop()}
                      </a>
                      <span className="tabular-nums text-muted-foreground">
                        {formatBytes(attachment.sizeBytes)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="border-t pt-3">
                <Button asChild size="sm" className="w-full">
                  <Link href={`/collaboration/${workspaceId}/applications/${detail.data.id}`}>
                    {t("openFullReview")}
                  </Link>
                </Button>
              </div>
              <div className="border-t pt-3">
                <ApplicationTimeline
                  items={detail.data.timeline.map((event) => ({
                    ...event,
                    actorName: event.actor?.name ?? event.actor?.username ?? null,
                  }))}
                />
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
