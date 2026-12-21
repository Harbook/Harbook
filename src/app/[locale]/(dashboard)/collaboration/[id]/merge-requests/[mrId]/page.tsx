"use client";

import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { AlertTriangle, Check, ChevronLeft, GitMerge, RotateCcw, X } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { ApiClientError } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { formatDate, formatRelativeTime } from "@/lib/format";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DiffView } from "@/components/collaboration/diff-view";
import { ConflictResolver } from "@/components/collaboration/conflict-resolver";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  useMergeMergeRequest,
  useMergeRequest,
  useReviewMergeRequest,
  useUpdateMergeRequest,
} from "@/hooks/use-collaboration-merge";
import { MergeRequestComments } from "@/components/collaboration/merge-request-comments";
import { useMrComments } from "@/hooks/use-collaboration-merge-comments";

export default function MergeRequestPage() {
  const { id, mrId } = useParams<{ id: string; mrId: string }>();
  const t = useTranslations("collaboration");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();

  const detail = useMergeRequest(id, mrId);
  const review = useReviewMergeRequest(id, mrId);
  const update = useUpdateMergeRequest(id, mrId);
  const merge = useMergeMergeRequest(id, mrId);
  const comments = useMrComments(id, mrId);
  const [activeBlockKey, setActiveBlockKey] = useState<string | null>(null);

  const commentCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const thread of comments.data ?? []) {
      if (!thread.blockKey) continue;
      counts[thread.blockKey] = (counts[thread.blockKey] ?? 0) + 1 + thread.replies.length;
    }
    return counts;
  }, [comments.data]);

  const [note, setNote] = useState("");
  const [showUnchanged, setShowUnchanged] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);

  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  if (detail.isLoading) return <LoadingState />;
  if (detail.isError || !detail.data) return <ErrorState onRetry={() => void detail.refetch()} />;

  const data = detail.data;
  const request = data.mergeRequest;
  const unresolved = data.conflicts.filter(
    (conflict) => conflict.resolution === "UNRESOLVED",
  ).length;
  const canParticipate = data.viewer.canReview || data.viewer.isAuthor || data.viewer.canMerge;
  const decide = async (decision: "APPROVED" | "CHANGES_REQUESTED" | "REJECTED") => {
    try {
      await review.mutateAsync({ decision, note: note.trim() || undefined });
      toast.success(t("mr.reviewSaved"));
      setNote("");
    } catch (error) {
      onError(error);
    }
  };

  const doMerge = async () => {
    try {
      const result = await merge.mutateAsync();
      toast.success(t("mr.mergedToast", { version: result.revisionVersion }));
      setMergeOpen(false);
    } catch (error) {
      onError(error);
    }
  };

  return (
    <div className="space-y-5">
      <Link
        href={`/collaboration/${id}`}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t("mr.backToWorkspace")}
      </Link>

      <Card className="ink-card grain overflow-hidden">
        <div className="h-1.5 bg-gradient-to-r from-[hsl(var(--ink))] via-[hsl(var(--amber))] to-[hsl(var(--teal))]" />
        <CardContent className="space-y-3 p-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="tabular-nums">
              #{request.number}
            </Badge>
            <Badge
              variant={
                request.status === "MERGED" || request.status === "APPROVED"
                  ? "success"
                  : "secondary"
              }
            >
              {t(`mr.status.${request.status}`)}
            </Badge>
            <Badge variant="outline" className="text-[10px] tabular-nums">
              {t("mr.approvalsCount", {
                current: request.approvals,
                required: request.requiredApprovals,
              })}
            </Badge>
            {data.targetChanged && (
              <Badge variant="warning" className="gap-1 text-[10px]">
                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                {t("mr.targetMoved")}
              </Badge>
            )}
          </div>
          <h1 className="text-balance text-2xl font-bold tracking-tight">{request.title}</h1>
          <p className="text-xs text-muted-foreground">
            <span className="font-mono">{request.branch.name}</span> → {data.target.title} ·{" "}
            {formatRelativeTime(request.createdAt, locale)}
          </p>
          {request.description && (
            <p className="whitespace-pre-wrap text-sm leading-7 text-muted-foreground">
              {request.description}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3 border-t pt-3">
            <span className="inline-flex items-center gap-2 text-xs">
              <Avatar
                src={request.author.avatarUrl}
                name={request.author.name ?? request.author.username}
                size="xs"
              />
              {request.author.name ?? request.author.username}
            </span>
            {request.reviewers.map((reviewer) => (
              <Badge key={reviewer.id} variant="outline" className="gap-1 text-[10px]">
                <Avatar
                  src={reviewer.avatarUrl}
                  name={reviewer.name ?? reviewer.username}
                  size="xs"
                />
                {reviewer.name ?? reviewer.username}
              </Badge>
            ))}
            {request.mergedAt && (
              <span className="teal-text text-xs">
                {t("mr.mergedAt", { date: formatDate(request.mergedAt, locale) })}
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {data.viewer.selfApprovalBlocked && (
        <p className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
          {t("mr.selfApprovalBlocked")}
        </p>
      )}

      <ConflictResolver
        workspaceId={id}
        mrId={mrId}
        conflicts={data.conflicts}
        canResolve={data.viewer.canResolve}
      />

      <Card>
        <CardContent className="space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{t("mr.changes")}</h2>
            <Switch
              label={t("diff.showUnchanged")}
              checked={showUnchanged}
              onCheckedChange={setShowUnchanged}
            />
          </div>
          <DiffView
            diff={data.diff}
            titleChange={data.titleChange}
            showUnchanged={showUnchanged}
            commentCounts={commentCounts}
            onComment={(blockKey) => setActiveBlockKey(blockKey)}
          />
        </CardContent>
      </Card>

      <MergeRequestComments
        workspaceId={id}
        mrId={mrId}
        threads={comments.data ?? []}
        isLoading={comments.isLoading}
        canParticipate={canParticipate}
        canModerate={data.viewer.canMerge || data.viewer.canReview}
        activeBlockKey={activeBlockKey}
        onClearBlock={() => setActiveBlockKey(null)}
      />

      {request.decisions.length > 0 && (
        <Card>
          <CardContent className="space-y-2 p-5">
            <h2 className="text-sm font-semibold">{t("mr.decisions")}</h2>
            <ul className="space-y-2">
              {request.decisions.map((decision) => (
                <li
                  key={decision.reviewer.id}
                  className="flex flex-wrap items-center gap-2 rounded-lg border p-3"
                >
                  <Avatar
                    src={decision.reviewer.avatarUrl}
                    name={decision.reviewer.name ?? decision.reviewer.username}
                    size="xs"
                  />
                  <span className="text-xs font-medium">
                    {decision.reviewer.name ?? decision.reviewer.username}
                  </span>
                  <Badge
                    variant={
                      decision.decision === "APPROVED"
                        ? "success"
                        : decision.decision === "REJECTED"
                          ? "destructive"
                          : "warning"
                    }
                    className="text-[10px]"
                  >
                    {t(`mr.decision.${decision.decision}`)}
                  </Badge>
                  {decision.note && (
                    <p className="w-full text-xs text-muted-foreground">{decision.note}</p>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {data.viewer.canReview && (
        <Card>
          <CardContent className="space-y-3 p-5">
            <h2 className="text-sm font-semibold">{t("mr.yourReview")}</h2>
            <Textarea
              label={t("mr.reviewNote")}
              hint={t("optional")}
              rows={3}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => void decide("APPROVED")} loading={review.isPending}>
                <Check className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                {t("mr.approve")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void decide("CHANGES_REQUESTED")}
                disabled={review.isPending}
              >
                <RotateCcw className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                {t("mr.requestChanges")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-destructive"
                onClick={() => void decide("REJECTED")}
                disabled={review.isPending}
              >
                <X className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                {t("mr.reject")}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap gap-2 border-t pt-4">
        {request.status === "DRAFT" && data.viewer.isAuthor && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => update.mutate("OPEN", { onError })}
            loading={update.isPending}
          >
            {t("mr.open")}
          </Button>
        )}
        {data.viewer.canMerge && (
          <Button size="sm" onClick={() => setMergeOpen(true)} disabled={unresolved > 0}>
            <GitMerge className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
            {t("mr.merge")}
          </Button>
        )}
        {data.viewer.canClose && (
          <Button
            size="sm"
            variant="ghost"
            className="text-destructive"
            onClick={() => update.mutate("CLOSE", { onError })}
            disabled={update.isPending}
          >
            {t("mr.close")}
          </Button>
        )}
        {data.viewer.canReopen && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => update.mutate("REOPEN", { onError })}
            loading={update.isPending}
          >
            {t("mr.reopen")}
          </Button>
        )}
        {unresolved > 0 && data.viewer.canMerge && (
          <span className="amber-text text-xs">{t("mr.resolveFirst")}</span>
        )}
      </div>

      <ConfirmDialog
        open={mergeOpen}
        onOpenChange={setMergeOpen}
        title={t("mr.mergeTitle")}
        description={t("mr.mergeDesc")}
        confirmLabel={t("mr.merge")}
        onConfirm={doMerge}
      />
      <span className="sr-only">{tCommon("actions")}</span>
    </div>
  );
}
