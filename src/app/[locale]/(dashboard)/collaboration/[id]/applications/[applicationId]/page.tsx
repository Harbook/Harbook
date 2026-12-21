"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  Check,
  ChevronLeft,
  ExternalLink,
  FileText,
  Lock,
  MessageSquare,
  RotateCcw,
  Star,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { ApiClientError } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { formatBytes, formatDate, formatRelativeTime } from "@/lib/format";
import { ArticleContent } from "@/components/articles/article-content";
import {
  ApplicationStatusBadge,
  ApplicationTimeline,
} from "@/components/collaboration/application-status";
import { ErrorState } from "@/components/shared/error-state";
import { LoadingState } from "@/components/shared/loading-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ApplicationDecisionValue } from "@/config/collaboration";
import {
  useAcceptApplication,
  useAddApplicationNote,
  useApplicationReviewDetail,
  useAssignApplicationReviewer,
  useDeleteApplicationNote,
  useEligibleReviewers,
  useSubmitApplicationReview,
  useUnassignApplicationReviewer,
} from "@/hooks/use-collaboration-application-review";

export default function ApplicationReviewPage() {
  const { id, applicationId } = useParams<{ id: string; applicationId: string }>();
  const t = useTranslations("collaboration.applicationReview");
  const tApps = useTranslations("collaboration.applications");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();

  const detail = useApplicationReviewDetail(id, applicationId);
  const eligible = useEligibleReviewers(
    id,
    applicationId,
    Boolean(detail.data?.viewer.canManageReviewers),
  );
  const review = useSubmitApplicationReview(id, applicationId);
  const accept = useAcceptApplication(id, applicationId);
  const addNote = useAddApplicationNote(id, applicationId);
  const removeNote = useDeleteApplicationNote(id, applicationId);
  const assign = useAssignApplicationReviewer(id, applicationId);
  const unassign = useUnassignApplicationReviewer(id, applicationId);

  const [note, setNote] = useState("");
  const [feedback, setFeedback] = useState("");
  const [internalNote, setInternalNote] = useState("");
  const [pendingDecision, setPendingDecision] = useState<ApplicationDecisionValue | null>(null);
  const [acceptOpen, setAcceptOpen] = useState(false);
  const [reviewerId, setReviewerId] = useState("");

  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  if (detail.isLoading) return <LoadingState />;
  if (detail.isError || !detail.data) return <ErrorState onRetry={() => void detail.refetch()} />;
  const data = detail.data;
  const latest = data.proposals[0] ?? null;

  const decide = async (decision: ApplicationDecisionValue) => {
    try {
      await review.mutateAsync({
        decision,
        note: internalNote.trim() || undefined,
        feedback: feedback.trim() || undefined,
      });
      toast.success(t("decisionSaved"));
      setPendingDecision(null);
      setFeedback("");
      setInternalNote("");
    } catch (error) {
      onError(error);
    }
  };

  const doAccept = async () => {
    try {
      const result = await accept.mutateAsync();
      toast.success(result.alreadyAccepted ? t("alreadyAccepted") : t("accepted"));
      setAcceptOpen(false);
    } catch (error) {
      onError(error);
    }
  };

  const needsFeedback =
    pendingDecision === "CHANGES_REQUESTED" || pendingDecision === "INFO_REQUESTED";

  return (
    <div className="space-y-6">
      <Link
        href={`/collaboration/${id}?tab=applications`}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t("backToQueue")}
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-balance text-2xl font-bold tracking-tight">
            {data.applicant.name ?? data.applicant.username}
          </h1>
          <p className="text-sm text-muted-foreground">
            {data.opportunity.title}
            {data.role && ` · ${data.role.title}`}
            {data.role?.chapter && ` · ${data.role.chapter.title}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ApplicationStatusBadge status={data.status} />
          <Badge variant="outline" className="text-[10px] tabular-nums">
            {t("approvalsCount", {
              current: data.stats.approvals,
              required: data.stats.requiredApprovals,
            })}
          </Badge>
          {data.stats.ownerApprovalRequired && (
            <Badge
              variant={data.stats.ownerApproved ? "success" : "secondary"}
              className="text-[10px]"
            >
              {data.stats.ownerApproved ? t("ownerApproved") : t("ownerPending")}
            </Badge>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          {/* Applicant */}
          <Card>
            <CardContent className="space-y-3 p-5">
              <div className="flex flex-wrap items-center gap-3">
                <Avatar
                  src={data.applicant.avatarUrl}
                  name={data.applicant.name ?? data.applicant.username}
                  size="md"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">@{data.applicant.username}</p>
                  <p className="text-[11px] tabular-nums text-muted-foreground">
                    {data.applicantPortfolio.articles} {tApps("portfolioArticles")} ·{" "}
                    {data.applicantPortfolio.books} {tApps("portfolioBooks")} ·{" "}
                    {t("memberSince", { date: formatDate(data.applicant.createdAt, locale) })}
                  </p>
                </div>
                <Button asChild size="sm" variant="outline">
                  <Link href={`/authors/${data.applicant.username}`}>
                    <ExternalLink className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    {tApps("viewProfile")}
                  </Link>
                </Button>
              </div>
              {data.applicant.bio && (
                <p className="text-xs leading-6 text-muted-foreground">{data.applicant.bio}</p>
              )}
            </CardContent>
          </Card>

          {/* Submission */}
          <Card>
            <CardContent className="space-y-4 p-5">
              <h2 className="text-sm font-semibold">{t("submission")}</h2>
              <div className="space-y-3 text-sm leading-7">
                <div>
                  <p className="text-xs font-semibold uppercase text-muted-foreground">
                    {tApps("composer.message")}
                  </p>
                  <p className="whitespace-pre-wrap">{data.message}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase text-muted-foreground">
                    {tApps("composer.contribution")}
                  </p>
                  <p className="whitespace-pre-wrap">{data.proposedContribution}</p>
                </div>
                {data.experience && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      {tApps("composer.experience")}
                    </p>
                    <p className="whitespace-pre-wrap text-muted-foreground">{data.experience}</p>
                  </div>
                )}
                {data.proposedChapterTitle && (
                  <p className="text-xs">
                    <span className="font-semibold">
                      {tApps("composer.proposedChapterTitle")}:{" "}
                    </span>
                    {data.proposedChapterTitle}
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Proposal versions */}
          {data.proposals.length > 0 && (
            <Card>
              <CardContent className="space-y-4 p-5">
                <h2 className="text-sm font-semibold">
                  {t("proposal")}{" "}
                  <span className="text-xs tabular-nums text-muted-foreground">
                    v{data.latestVersion}
                  </span>
                </h2>
                {latest && (
                  <div className="space-y-2">
                    <p className="font-medium">{latest.title}</p>
                    {latest.outline && (
                      <p className="whitespace-pre-wrap rounded-lg bg-muted/30 p-3 text-xs leading-6">
                        {latest.outline}
                      </p>
                    )}
                    <div className="content-prose max-h-[55vh] overflow-y-auto">
                      <ArticleContent content={latest.content} />
                    </div>
                    <p className="text-[11px] tabular-nums text-muted-foreground">
                      {latest.wordCount.toLocaleString(locale)} ·{" "}
                      {formatRelativeTime(latest.createdAt, locale)}
                    </p>
                  </div>
                )}
                {data.proposals.length > 1 && (
                  <details className="rounded-lg border p-3">
                    <summary className="cursor-pointer text-xs font-semibold">
                      {t("previousVersions", { count: data.proposals.length - 1 })}
                    </summary>
                    <ul className="mt-2 space-y-2">
                      {data.proposals.slice(1).map((proposal) => (
                        <li key={proposal.id} className="rounded-md bg-muted/20 p-2 text-xs">
                          <p className="font-medium">
                            v{proposal.version} · {proposal.title}
                          </p>
                          <p className="text-[11px] tabular-nums text-muted-foreground">
                            {proposal.wordCount.toLocaleString(locale)} ·{" "}
                            {formatDate(proposal.createdAt, locale)}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </CardContent>
            </Card>
          )}

          {/* References + attachments */}
          {(data.references.length > 0 || data.attachments.length > 0) && (
            <Card>
              <CardContent className="space-y-3 p-5">
                <h2 className="text-sm font-semibold">{t("supporting")}</h2>
                {data.references.map((reference, index) => (
                  <a
                    key={`${reference.url}-${index}`}
                    href={reference.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block truncate text-xs text-primary hover:underline"
                  >
                    {reference.label}
                  </a>
                ))}
                {data.attachments.map((attachment) => (
                  <div key={attachment.id} className="flex items-center gap-2 text-xs">
                    <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {/* Internal notes */}
          <Card className="border-[hsl(var(--amber)/0.4)]">
            <CardContent className="space-y-3 p-5">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <Lock className="amber-text h-4 w-4" aria-hidden="true" />
                {t("internalNotes")}
              </h2>
              <p className="text-[11px] text-muted-foreground">{t("internalNotesHint")}</p>
              {data.notes.length === 0 ? (
                <p className="py-3 text-center text-xs text-muted-foreground">{t("noNotes")}</p>
              ) : (
                <ul className="space-y-2">
                  {data.notes.map((entry) => (
                    <li key={entry.id} className="flex items-start gap-2 rounded-lg border p-3">
                      <Avatar
                        src={entry.author.avatarUrl}
                        name={entry.author.name ?? entry.author.username}
                        size="xs"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] text-muted-foreground">
                          {entry.author.name ?? entry.author.username} ·{" "}
                          {formatRelativeTime(entry.createdAt, locale)}
                        </p>
                        <p className="whitespace-pre-wrap text-xs leading-6">{entry.body}</p>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 text-destructive"
                        aria-label={tCommon("delete")}
                        onClick={() => removeNote.mutate(entry.id, { onError })}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {data.viewer.canWriteNotes && (
                <div className="space-y-2 border-t pt-3">
                  <Textarea
                    label={t("addNote")}
                    rows={2}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    loading={addNote.isPending}
                    disabled={!note.trim()}
                    onClick={async () => {
                      try {
                        await addNote.mutateAsync(note.trim());
                        setNote("");
                      } catch (error) {
                        onError(error);
                      }
                    }}
                  >
                    <MessageSquare className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    {t("postNote")}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* ---------------- Sidebar ---------------- */}
        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          {/* Decisions */}
          <Card>
            <CardContent className="space-y-3 p-5">
              <h2 className="text-sm font-semibold">{t("decisions")}</h2>
              {data.reviews.length === 0 ? (
                <p className="text-xs text-muted-foreground">{t("noDecisions")}</p>
              ) : (
                <ul className="space-y-2">
                  {data.reviews.map((entry) => (
                    <li key={entry.id} className="rounded-lg border p-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Avatar
                          src={entry.reviewer.avatarUrl}
                          name={entry.reviewer.name ?? entry.reviewer.username}
                          size="xs"
                        />
                        <span className="text-[11px] font-medium">
                          {entry.reviewer.name ?? entry.reviewer.username}
                        </span>
                        <Badge variant="outline" className="text-[10px]">
                          {t(`decision.${entry.decision}`)}
                        </Badge>
                      </div>
                      {entry.note && (
                        <p className="mt-1 whitespace-pre-wrap text-[11px] leading-5 text-muted-foreground">
                          {entry.note}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {data.viewer.canReview && (
                <div className="space-y-2 border-t pt-3">
                  <Textarea
                    label={t("internalNote")}
                    hint={tCommon("optional")}
                    rows={2}
                    value={internalNote}
                    onChange={(event) => setInternalNote(event.target.value)}
                  />
                  <div className="grid gap-2">
                    <Button
                      size="sm"
                      onClick={() => void decide("APPROVED")}
                      loading={review.isPending}
                    >
                      <Check className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      {t("approve")}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void decide("SHORTLISTED")}
                      disabled={review.isPending}
                    >
                      <Star className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      {t("shortlist")}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setPendingDecision("CHANGES_REQUESTED")}
                      disabled={review.isPending}
                    >
                      <RotateCcw className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      {t("requestChanges")}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setPendingDecision("INFO_REQUESTED")}
                      disabled={review.isPending}
                    >
                      <MessageSquare className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      {t("requestInfo")}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={() => setPendingDecision("REJECTED")}
                      disabled={review.isPending}
                    >
                      <X className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      {t("reject")}
                    </Button>
                  </div>
                </div>
              )}

              {data.viewer.isApplicant && (
                <p className="text-[11px] text-muted-foreground">{t("cannotReviewOwn")}</p>
              )}
            </CardContent>
          </Card>

          {/* Acceptance */}
          <Card className={data.viewer.canAccept ? "border-[hsl(var(--teal)/0.5)]" : undefined}>
            <CardContent className="space-y-3 p-5">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <UserCheck className="teal-text h-4 w-4" aria-hidden="true" />
                {t("acceptance")}
              </h2>
              <dl className="space-y-1 text-[11px]">
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">{t("capacity")}</dt>
                  <dd className="tabular-nums">
                    {data.capacity.activeMembers}
                    {data.capacity.maxContributors !== null &&
                      ` / ${data.capacity.maxContributors}`}
                  </dd>
                </div>
                {data.capacity.roleSlots !== null && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">{t("roleSlots")}</dt>
                    <dd className="tabular-nums">
                      {data.capacity.roleFilled} / {data.capacity.roleSlots}
                    </dd>
                  </div>
                )}
                {data.role && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">{t("grantedRole")}</dt>
                    <dd>{data.role.grantedRole}</dd>
                  </div>
                )}
              </dl>
              <p className="text-[11px] leading-6 text-muted-foreground">{t("acceptHint")}</p>

              {data.status === "ACCEPTED" ? (
                <Button asChild size="sm" variant="outline" className="w-full">
                  <Link href={`/collaboration/${id}`}>{t("openWorkspace")}</Link>
                </Button>
              ) : data.viewer.canAccept ? (
                <Button size="sm" className="w-full" onClick={() => setAcceptOpen(true)}>
                  <UserCheck className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  {t("acceptAndGrant")}
                </Button>
              ) : (
                <p className="amber-text text-[11px]">{t("notReadyToAccept")}</p>
              )}
            </CardContent>
          </Card>

          {/* Reviewers */}
          <Card>
            <CardContent className="space-y-3 p-5">
              <h2 className="text-sm font-semibold">{t("reviewers")}</h2>
              {data.reviewers.length === 0 ? (
                <p className="text-xs text-muted-foreground">{t("noReviewers")}</p>
              ) : (
                <ul className="space-y-2">
                  {data.reviewers.map((entry) => (
                    <li key={entry.id} className="flex items-center gap-2">
                      <Avatar
                        src={entry.user.avatarUrl}
                        name={entry.user.name ?? entry.user.username}
                        size="xs"
                      />
                      <span className="min-w-0 flex-1 truncate text-xs">
                        {entry.user.name ?? entry.user.username}
                      </span>
                      {data.viewer.canManageReviewers && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-destructive"
                          aria-label={tCommon("delete")}
                          onClick={() => unassign.mutate(entry.user.id, { onError })}
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {data.viewer.canManageReviewers && (eligible.data?.eligible.length ?? 0) > 0 && (
                <div className="space-y-2 border-t pt-3">
                  <Select value={reviewerId} onValueChange={setReviewerId}>
                    <SelectTrigger label={t("assignReviewer")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(eligible.data?.eligible ?? [])
                        .filter((person) => person.id !== data.applicant.id)
                        .map((person) => (
                          <SelectItem key={person.id} value={person.id}>
                            {person.name ?? person.username}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!reviewerId}
                    loading={assign.isPending}
                    onClick={() =>
                      assign.mutate(reviewerId, {
                        onSuccess: () => {
                          setReviewerId("");
                          toast.success(t("reviewerAssigned"));
                        },
                        onError,
                      })
                    }
                  >
                    <UserPlus className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    {t("assign")}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* History */}
          <Card>
            <CardContent className="space-y-3 p-5">
              <h2 className="text-sm font-semibold">{tApps("history")}</h2>
              <ApplicationTimeline
                items={data.timeline.map((event) => ({
                  ...event,
                  actorName: event.actor?.name ?? event.actor?.username ?? null,
                }))}
              />
              {data.pastReviews.length > 0 && (
                <details className="border-t pt-3">
                  <summary className="cursor-pointer text-xs font-semibold">
                    {t("pastDecisions", { count: data.pastReviews.length })}
                  </summary>
                  <ul className="mt-2 space-y-1">
                    {data.pastReviews.map((entry) => (
                      <li key={entry.id} className="text-[11px] text-muted-foreground">
                        v{entry.proposalVersion} · {entry.reviewer.name ?? entry.reviewer.username}{" "}
                        · {t(`decision.${entry.decision}`)}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </CardContent>
          </Card>
        </aside>
      </div>

      {/* Feedback dialog for changes / info / rejection */}
      <ConfirmDialog
        open={pendingDecision !== null}
        onOpenChange={(open) => !open && setPendingDecision(null)}
        title={pendingDecision ? t(`decision.${pendingDecision}`) : ""}
        description={t("feedbackDialogHint")}
        confirmLabel={tCommon("confirm")}
        destructive={pendingDecision === "REJECTED"}
        onConfirm={async () => {
          if (pendingDecision) await decide(pendingDecision);
        }}
      />

      {pendingDecision && (
        <Card className="border-[hsl(var(--ink)/0.4)]">
          <CardContent className="space-y-2 p-5">
            <Textarea
              label={t("publicFeedback")}
              hint={needsFeedback ? t("feedbackRequired") : tCommon("optional")}
              rows={3}
              value={feedback}
              onChange={(event) => setFeedback(event.target.value)}
            />
            <p className="text-[11px] text-muted-foreground">{t("feedbackVisibleHint")}</p>
          </CardContent>
        </Card>
      )}

      <ConfirmDialog
        open={acceptOpen}
        onOpenChange={setAcceptOpen}
        title={t("acceptTitle")}
        description={t("acceptDesc")}
        confirmLabel={t("acceptAndGrant")}
        onConfirm={doAccept}
      />
    </div>
  );
}
