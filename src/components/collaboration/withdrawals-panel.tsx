"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { AlertTriangle, Check, FileMinus2, Plus, X } from "lucide-react";
import { ApiClientError } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { formatRelativeTime } from "@/lib/format";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingState } from "@/components/shared/loading-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Avatar } from "@/components/ui/avatar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/hooks/use-auth";
import type { Capability, WithdrawalTypeValue } from "@/config/collaboration";
import type { MemberOverview } from "@/hooks/use-collaboration";
import { useContributions } from "@/hooks/use-collaboration-attribution";
import { useWorkspaceChapters } from "@/hooks/use-collaboration-content";
import {
  useCancelWithdrawal,
  useCompleteWithdrawal,
  useCreateWithdrawal,
  useReviewWithdrawal,
  useWithdrawal,
  useWithdrawals,
} from "@/hooks/use-collaboration-withdrawals";

const STATUS_VARIANT: Record<
  string,
  "success" | "warning" | "destructive" | "secondary" | "outline"
> = {
  PENDING: "outline",
  UNDER_REVIEW: "warning",
  APPROVED: "success",
  REJECTED: "destructive",
  CANCELLED: "secondary",
  COMPLETED: "success",
};

export interface WithdrawalsPanelProps {
  workspaceId: string;
  overview: MemberOverview;
  initialRequestId?: string | null;
}

export function WithdrawalsPanel({
  workspaceId,
  overview,
  initialRequestId,
}: WithdrawalsPanelProps) {
  const t = useTranslations("collaboration.withdrawals");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();
  const { user } = useAuth();

  const caps = new Set<Capability>(overview.capabilities);
  const canReview = caps.has("withdrawal.review");
  const isBook = overview.workspace.targetType === "BOOK";

  const requests = useWithdrawals(workspaceId);
  const contributions = useContributions(workspaceId);
  const chapters = useWorkspaceChapters(workspaceId, isBook);

  const create = useCreateWithdrawal(workspaceId);
  const review = useReviewWithdrawal(workspaceId);
  const cancel = useCancelWithdrawal(workspaceId);
  const complete = useCompleteWithdrawal(workspaceId);

  const [open, setOpen] = useState(false);
  const [type, setType] = useState<WithdrawalTypeValue>("CONTRIBUTION");
  const [targetId, setTargetId] = useState("");
  const [reason, setReason] = useState("");
  const [openRequestId, setOpenRequestId] = useState<string | null>(initialRequestId ?? null);
  const [completeTarget, setCompleteTarget] = useState<string | null>(null);

  useEffect(() => {
    if (initialRequestId) setOpenRequestId(initialRequestId);
  }, [initialRequestId]);

  const detail = useWithdrawal(workspaceId, openRequestId);

  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  const myContributions = (contributions.data ?? []).filter(
    (row) => row.user.id === user?.id && !row.voidedAt,
  );
  const availableChapters = (chapters.data ?? []).filter(
    (chapter) => chapter.workflowStatus !== "ARCHIVED",
  );
  const canRequestChapter = isBook && (overview.isOwner || caps.has("chapter.assign"));

  const submit = async () => {
    try {
      await create.mutateAsync({
        type,
        ...(type === "CHAPTER" ? { chapterId: targetId } : { contributionId: targetId }),
        reason: reason.trim(),
      });
      toast.success(t("created"));
      setOpen(false);
      setReason("");
      setTargetId("");
    } catch (error) {
      onError(error);
    }
  };

  const act = (requestId: string, action: "START_REVIEW" | "APPROVE" | "REJECT") =>
    review.mutate(
      { requestId, action },
      {
        onSuccess: () => toast.success(t("reviewed")),
        onError,
      },
    );

  if (requests.isLoading) return <LoadingState />;
  const items = requests.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight">
          {t("title")}{" "}
          <span className="text-sm tabular-nums text-muted-foreground">({items.length})</span>
        </h2>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
          {t("create")}
        </Button>
      </div>

      <p className="rounded-lg border bg-muted/30 p-3 text-xs leading-6 text-muted-foreground">
        {t("policy")}
      </p>

      {items.length === 0 ? (
        <EmptyState icon={FileMinus2} title={t("empty")} description={t("emptyDesc")} />
      ) : (
        <ul className="space-y-2">
          {items.map((request) => (
            <li key={request.id}>
              <Card>
                <CardContent className="space-y-2 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Avatar
                      src={request.requester.avatarUrl}
                      name={request.requester.name ?? request.requester.username}
                      size="xs"
                    />
                    <span className="text-xs font-medium">
                      {request.requester.name ?? request.requester.username}
                    </span>
                    <Badge variant="outline" className="text-[10px]">
                      {t(`type.${request.type}`)}
                    </Badge>
                    <Badge variant={STATUS_VARIANT[request.status] ?? "outline"}>
                      {t(`status.${request.status}`)}
                    </Badge>
                    {request.mergedAtRequest && (
                      <Badge variant="warning" className="gap-1 text-[10px]">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        {t("alreadyMerged")}
                      </Badge>
                    )}
                    <span className="ms-auto text-[11px] text-muted-foreground">
                      {formatRelativeTime(request.createdAt, locale)}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{request.targetSummary}</p>
                  <p className="line-clamp-2 text-sm leading-6">{request.reason}</p>
                  <div className="flex flex-wrap gap-2 border-t pt-2">
                    <Button size="sm" variant="ghost" onClick={() => setOpenRequestId(request.id)}>
                      {t("details")}
                    </Button>
                    {canReview && request.status === "PENDING" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => act(request.id, "START_REVIEW")}
                        loading={review.isPending}
                      >
                        {t("startReview")}
                      </Button>
                    )}
                    {canReview &&
                      (request.status === "PENDING" || request.status === "UNDER_REVIEW") && (
                        <>
                          <Button
                            size="sm"
                            onClick={() => act(request.id, "APPROVE")}
                            loading={review.isPending}
                          >
                            <Check className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                            {t("approve")}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-destructive"
                            onClick={() => act(request.id, "REJECT")}
                            disabled={review.isPending}
                          >
                            {t("reject")}
                          </Button>
                        </>
                      )}
                    {canReview && request.status === "APPROVED" && (
                      <Button size="sm" onClick={() => setCompleteTarget(request.id)}>
                        {t("complete")}
                      </Button>
                    )}
                    {request.requester.id === user?.id &&
                      (request.status === "PENDING" || request.status === "UNDER_REVIEW") && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive"
                          onClick={() =>
                            cancel.mutate(
                              { requestId: request.id },
                              {
                                onSuccess: () => toast.success(t("cancelled")),
                                onError,
                              },
                            )
                          }
                          loading={cancel.isPending}
                        >
                          <X className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                          {t("cancel")}
                        </Button>
                      )}
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}

      {/* Create */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("create")}</DialogTitle>
          </DialogHeader>
          <Select
            value={type}
            onValueChange={(value) => {
              setType(value as WithdrawalTypeValue);
              setTargetId("");
            }}
          >
            <SelectTrigger label={t("typeLabel")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="CONTRIBUTION">{t("type.CONTRIBUTION")}</SelectItem>
              {canRequestChapter && <SelectItem value="CHAPTER">{t("type.CHAPTER")}</SelectItem>}
            </SelectContent>
          </Select>

          {type === "CONTRIBUTION" ? (
            myContributions.length === 0 ? (
              <p className="py-3 text-center text-sm text-muted-foreground">
                {t("noOwnContributions")}
              </p>
            ) : (
              <Select value={targetId} onValueChange={setTargetId}>
                <SelectTrigger label={t("contribution")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {myContributions.map((row) => (
                    <SelectItem key={row.id} value={row.id}>
                      {row.kind}
                      {row.chapter ? ` · ${row.chapter.title}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )
          ) : (
            <Select value={targetId} onValueChange={setTargetId}>
              <SelectTrigger label={t("chapter")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {availableChapters.map((chapter) => (
                  <SelectItem key={chapter.id} value={chapter.id}>
                    {chapter.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Textarea
            label={t("reason")}
            hint={t("reasonHint")}
            rows={4}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {tCommon("cancel")}
            </Button>
            <Button
              onClick={() => void submit()}
              loading={create.isPending}
              disabled={!targetId || reason.trim().length < 10}
            >
              {t("submit")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Detail */}
      <Dialog
        open={openRequestId !== null}
        onOpenChange={(value) => !value && setOpenRequestId(null)}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("details")}</DialogTitle>
          </DialogHeader>
          {detail.isLoading ? (
            <LoadingState />
          ) : detail.data ? (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <Badge variant="outline">{t(`type.${detail.data.request.type}`)}</Badge>
                <Badge variant={STATUS_VARIANT[detail.data.request.status] ?? "outline"}>
                  {t(`status.${detail.data.request.status}`)}
                </Badge>
              </div>
              <p className="text-sm leading-7">{detail.data.request.reason}</p>
              {detail.data.request.reviewNote && (
                <p className="rounded-md bg-muted/40 p-2 text-xs">
                  {detail.data.request.reviewNote}
                </p>
              )}

              <div className="space-y-1 border-t pt-3">
                <p className="text-xs font-semibold">{t("effects")}</p>
                {detail.data.execution.effects.map((effect) => (
                  <p key={effect} className="text-[11px] text-muted-foreground">
                    • {t(`effect.${effect}`)}
                  </p>
                ))}
                {detail.data.execution.blockingReason && (
                  <p className="flex items-start gap-2 rounded-md border border-[hsl(var(--amber)/0.5)] bg-[hsl(var(--amber)/0.08)] p-2 text-[11px]">
                    <AlertTriangle
                      className="amber-text mt-0.5 h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    {t(`blocking.${detail.data.execution.blockingReason}`)}
                  </p>
                )}
              </div>

              {detail.data.reviews.length > 0 && (
                <div className="space-y-1 border-t pt-3">
                  <p className="text-xs font-semibold">{t("history")}</p>
                  {detail.data.reviews.map((entry) => (
                    <p key={entry.id} className="text-[11px] text-muted-foreground">
                      {entry.reviewer.name ?? entry.reviewer.username} ·{" "}
                      {t(`decision.${entry.decision}`)} ·{" "}
                      {formatRelativeTime(entry.createdAt, locale)}
                      {entry.note && ` — ${entry.note}`}
                    </p>
                  ))}
                </div>
              )}

              {detail.data.request.resolutionSummary && (
                <p className="teal-text border-t pt-3 text-[11px]">
                  {t("resolved")}: {detail.data.request.resolutionSummary}
                </p>
              )}

              {detail.data.viewer.canComplete && (
                <DialogFooter>
                  <Button onClick={() => setCompleteTarget(detail.data!.request.id)}>
                    {t("complete")}
                  </Button>
                </DialogFooter>
              )}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={completeTarget !== null}
        onOpenChange={(value) => !value && setCompleteTarget(null)}
        title={t("completeTitle")}
        description={t("completeDesc")}
        confirmLabel={t("complete")}
        destructive
        onConfirm={async () => {
          if (!completeTarget) return;
          try {
            await complete.mutateAsync(completeTarget);
            toast.success(t("completed"));
            setCompleteTarget(null);
            setOpenRequestId(null);
          } catch (error) {
            onError(error);
          }
        }}
      />
    </div>
  );
}
