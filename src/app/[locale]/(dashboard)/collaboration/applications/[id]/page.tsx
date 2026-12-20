"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ChevronLeft, ExternalLink, Paperclip, Rocket, RotateCcw, Save, X } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { ApiClientError } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { formatBytes, formatDate, formatRelativeTime } from "@/lib/format";
import { ArticleContent } from "@/components/articles/article-content";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/shared/error-state";
import { LoadingState } from "@/components/shared/loading-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TiptapEditor } from "@/components/editor/tiptap-editor";
import { EditorToolbar } from "@/components/editor/toolbar";
import {
  ApplicationStatusBadge,
  ApplicationTimeline,
} from "@/components/collaboration/application-status";
import {
  useAddProposal,
  useMyApplication,
  useSubmitApplication,
  useWithdrawApplication,
} from "@/hooks/use-collaboration-applications";

export default function MyApplicationPage() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations("collaboration.applications");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();

  const detail = useMyApplication(id);
  const submit = useSubmitApplication(id);
  const withdraw = useWithdrawApplication(id);
  const addProposal = useAddProposal(id);

  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [resubmitOpen, setResubmitOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState<unknown>({
    type: "doc",
    content: [{ type: "paragraph" }],
  });
  const [editor, setEditor] = useState<import("@tiptap/react").Editor | null>(null);

  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  if (detail.isLoading) return <LoadingState />;
  if (detail.isError || !detail.data) return <ErrorState onRetry={() => void detail.refetch()} />;
  const application = detail.data;

  const openResubmit = () => {
    setTitle(application.latestProposal?.title ?? "");
    setContent(
      application.latestProposal?.content ?? { type: "doc", content: [{ type: "paragraph" }] },
    );
    setResubmitOpen(true);
  };

  const doResubmit = async () => {
    try {
      await addProposal.mutateAsync({ title: title.trim(), content });
      toast.success(t("resubmitted"));
      setResubmitOpen(false);
    } catch (error) {
      onError(error);
    }
  };

  return (
    <div className="space-y-6">
      <Link
        href="/collaboration/applications"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t("backToList")}
      </Link>

      <PageHeader
        title={application.opportunity.title}
        description={application.workspace.project?.title ?? undefined}
        actions={<ApplicationStatusBadge status={application.status} />}
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          {application.status === "CHANGES_REQUESTED" && application.decisionNote && (
            <Card className="border-[hsl(var(--amber)/0.5)]">
              <CardContent className="space-y-2 p-5">
                <p className="amber-text text-sm font-semibold">{t("reviewerFeedback")}</p>
                <p className="whitespace-pre-wrap text-sm leading-7">{application.decisionNote}</p>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardContent className="space-y-4 p-5">
              <h2 className="text-sm font-semibold">{t("yourSubmission")}</h2>
              <div className="space-y-3 text-sm leading-7">
                <div>
                  <p className="text-xs font-semibold uppercase text-muted-foreground">
                    {t("composer.message")}
                  </p>
                  <p className="whitespace-pre-wrap">{application.message}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase text-muted-foreground">
                    {t("composer.contribution")}
                  </p>
                  <p className="whitespace-pre-wrap">{application.proposedContribution}</p>
                </div>
                {application.experience && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      {t("composer.experience")}
                    </p>
                    <p className="whitespace-pre-wrap">{application.experience}</p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {application.latestProposal && (
            <Card>
              <CardContent className="space-y-3 p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-semibold">{application.latestProposal.title}</h2>
                  <Badge variant="outline" className="text-[10px] tabular-nums">
                    v{application.latestProposal.version}
                  </Badge>
                </div>
                {application.latestProposal.outline && (
                  <p className="whitespace-pre-wrap rounded-lg bg-muted/30 p-3 text-xs leading-6">
                    {application.latestProposal.outline}
                  </p>
                )}
                <div className="content-prose max-h-[60vh] overflow-y-auto">
                  <ArticleContent content={application.latestProposal.content} />
                </div>
              </CardContent>
            </Card>
          )}

          {application.references.length > 0 && (
            <Card>
              <CardContent className="space-y-2 p-5">
                <h2 className="text-sm font-semibold">{t("composer.references")}</h2>
                <ul className="space-y-1">
                  {application.references.map((reference, index) => (
                    <li key={`${reference.url}-${index}`}>
                      <a
                        href={reference.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline"
                      >
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        {reference.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          {application.attachments.length > 0 && (
            <Card>
              <CardContent className="space-y-2 p-5">
                <h2 className="flex items-center gap-2 text-sm font-semibold">
                  <Paperclip className="h-4 w-4" aria-hidden="true" />
                  {t("composer.attachments")}
                </h2>
                <ul className="space-y-1">
                  {application.attachments.map((attachment) => (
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
              </CardContent>
            </Card>
          )}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <Card>
            <CardContent className="space-y-3 p-5">
              {application.workspace.owner && (
                <div className="flex items-center gap-2">
                  <Avatar
                    src={application.workspace.owner.avatarUrl}
                    name={application.workspace.owner.name ?? application.workspace.owner.username}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium">
                      {application.workspace.owner.name ?? application.workspace.owner.username}
                    </p>
                    <p className="text-[11px] text-muted-foreground">{t("projectOwner")}</p>
                  </div>
                </div>
              )}
              <dl className="space-y-1.5 border-t pt-3 text-[11px]">
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">{t("versions")}</dt>
                  <dd className="font-semibold tabular-nums">{application.counts.proposals}</dd>
                </div>
                {application.submittedAt && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">{t("submittedOn")}</dt>
                    <dd>{formatDate(application.submittedAt, locale)}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">{t("lastUpdate")}</dt>
                  <dd>{formatRelativeTime(application.lastActivityAt, locale)}</dd>
                </div>
              </dl>

              <div className="flex flex-col gap-2 border-t pt-3">
                {application.canSubmit && (
                  <Button
                    size="sm"
                    onClick={() =>
                      submit.mutate(undefined, {
                        onSuccess: () => toast.success(t("composer.submitted")),
                        onError,
                      })
                    }
                    loading={submit.isPending}
                  >
                    <Rocket className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    {t("composer.submit")}
                  </Button>
                )}
                {application.canResubmit && (
                  <Button size="sm" variant="outline" onClick={openResubmit}>
                    <RotateCcw className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    {t("resubmit")}
                  </Button>
                )}
                {application.status === "ACCEPTED" && (
                  <Button asChild size="sm">
                    <Link href={`/collaboration/${application.workspace.id}`}>
                      {t("openWorkspace")}
                    </Link>
                  </Button>
                )}
                {application.canWithdraw && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    onClick={() => setWithdrawOpen(true)}
                  >
                    <X className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    {t("withdraw")}
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-3 p-5">
              <h2 className="text-sm font-semibold">{t("history")}</h2>
              <ApplicationTimeline items={application.timeline} />
            </CardContent>
          </Card>
        </aside>
      </div>

      <ConfirmDialog
        open={withdrawOpen}
        onOpenChange={setWithdrawOpen}
        title={t("withdrawTitle")}
        description={t("withdrawDesc")}
        confirmLabel={t("withdraw")}
        destructive
        onConfirm={async () => {
          try {
            await withdraw.mutateAsync();
            toast.success(t("withdrawn"));
            setWithdrawOpen(false);
          } catch (error) {
            onError(error);
          }
        }}
      />

      <Dialog open={resubmitOpen} onOpenChange={setResubmitOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("resubmit")}</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">{t("resubmitHint")}</p>
          <Input
            label={t("composer.proposalTitle")}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <EditorToolbar editor={editor} />
          <TiptapEditor content={content} onChange={setContent} onReady={setEditor} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setResubmitOpen(false)}>
              {tCommon("cancel")}
            </Button>
            <Button
              onClick={() => void doResubmit()}
              loading={addProposal.isPending}
              disabled={!title.trim()}
            >
              <Save className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
              {t("resubmit")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <span className="sr-only">{t("yourSubmission")}</span>
    </div>
  );
}
