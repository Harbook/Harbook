"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Award, Plus, ShieldOff } from "lucide-react";
import { ApiClientError } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { formatRelativeTime } from "@/lib/format";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingState } from "@/components/shared/loading-state";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
import {
  CONTRIBUTION_KINDS,
  type Capability,
  type ContributionKindValue,
} from "@/config/collaboration";
import type { MemberOverview } from "@/hooks/use-collaboration";
import {
  useContributionSummary,
  useContributions,
  useRecordContribution,
  useVoidContribution,
  type ContributionRow,
} from "@/hooks/use-collaboration-attribution";

export interface ContributionsPanelProps {
  workspaceId: string;
  overview: MemberOverview;
}

export function ContributionsPanel({ workspaceId, overview }: ContributionsPanelProps) {
  const t = useTranslations("collaboration.contributions");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();

  const caps = new Set<Capability>(overview.capabilities);
  const canRecord = caps.has("contribution.record") || caps.has("workspace.settings");

  const contributions = useContributions(workspaceId);
  const summary = useContributionSummary(workspaceId);
  const record = useRecordContribution(workspaceId);
  const voidRecord = useVoidContribution(workspaceId);

  const [open, setOpen] = useState(false);
  const [userId, setUserId] = useState("");
  const [kind, setKind] = useState<ContributionKindValue>("RESEARCH");
  const [wordCount, setWordCount] = useState("0");
  const [note, setNote] = useState("");
  const [voidTarget, setVoidTarget] = useState<ContributionRow | null>(null);
  const [voidReason, setVoidReason] = useState("");

  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  const submit = async () => {
    try {
      await record.mutateAsync({
        userId,
        kind,
        wordCount: Number(wordCount) || 0,
        note: note.trim() || undefined,
      });
      toast.success(t("recorded"));
      setOpen(false);
      setNote("");
      setWordCount("0");
      setUserId("");
    } catch (error) {
      onError(error);
    }
  };

  const submitVoid = async () => {
    if (!voidTarget) return;
    try {
      await voidRecord.mutateAsync({ recordId: voidTarget.id, reason: voidReason.trim() });
      toast.success(t("voided"));
      setVoidTarget(null);
      setVoidReason("");
    } catch (error) {
      onError(error);
    }
  };

  if (contributions.isLoading) return <LoadingState />;
  const items = contributions.data ?? [];

  return (
    <Card>
      <CardContent className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Award className="amber-text h-4 w-4" aria-hidden="true" />
            {t("title")}
          </h2>
          {canRecord && (
            <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
              <Plus className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
              {t("record")}
            </Button>
          )}
        </div>

        {(summary.data?.contributors.length ?? 0) > 0 && (
          <ul className="grid gap-2 sm:grid-cols-2">
            {summary.data!.contributors.map((entry) => (
              <li key={entry.userId} className="flex items-center gap-2 rounded-lg border p-3">
                <Avatar
                  src={entry.user?.avatarUrl ?? null}
                  name={entry.user?.name ?? entry.user?.username ?? "—"}
                  size="xs"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium">
                    {entry.user?.name ?? entry.user?.username ?? "—"}
                  </p>
                  <p className="text-[11px] tabular-nums text-muted-foreground">
                    {t("events", { count: entry.total })} · {entry.words.toLocaleString(locale)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}

        {items.length === 0 ? (
          <EmptyState icon={Award} title={t("empty")} description={t("emptyDesc")} />
        ) : (
          <ul className="space-y-2">
            {items.map((row) => (
              <li
                key={row.id}
                className={`flex flex-wrap items-center gap-2 rounded-lg border p-3 ${row.voidedAt ? "opacity-60" : ""}`}
              >
                <Avatar
                  src={row.user.avatarUrl}
                  name={row.user.name ?? row.user.username}
                  size="xs"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium">
                    {row.user.name ?? row.user.username}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {t(`kind.${row.kind}`)}
                    {row.chapter && ` · ${row.chapter.title}`}
                    {row.mergeRequest && ` · #${row.mergeRequest.number}`}
                    {" · "}
                    {formatRelativeTime(row.createdAt, locale)}
                  </p>
                  {row.voidReason && (
                    <p className="text-[11px] text-destructive">{row.voidReason}</p>
                  )}
                </div>
                {row.isAuto && (
                  <Badge variant="outline" className="text-[10px]">
                    {t("auto")}
                  </Badge>
                )}
                {row.voidedAt && (
                  <Badge variant="destructive" className="text-[10px]">
                    {t("voidedBadge")}
                  </Badge>
                )}
                {canRecord && !row.voidedAt && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-destructive"
                    onClick={() => {
                      setVoidTarget(row);
                      setVoidReason("");
                    }}
                  >
                    <ShieldOff className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                    {t("void")}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}

        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{t("record")}</DialogTitle>
            </DialogHeader>
            <Select value={userId} onValueChange={setUserId}>
              <SelectTrigger label={t("contributor")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {overview.members.map((member) => (
                  <SelectItem key={member.user.id} value={member.user.id}>
                    {member.user.name ?? member.user.username}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={kind} onValueChange={(value) => setKind(value as ContributionKindValue)}>
              <SelectTrigger label={t("kindLabel")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CONTRIBUTION_KINDS.map((value) => (
                  <SelectItem key={value} value={value}>
                    {t(`kind.${value}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              label={t("words")}
              type="number"
              min="0"
              value={wordCount}
              onChange={(event) => setWordCount(event.target.value)}
            />
            <Textarea
              label={t("note")}
              rows={2}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>
                {tCommon("cancel")}
              </Button>
              <Button onClick={() => void submit()} loading={record.isPending} disabled={!userId}>
                {tCommon("save")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={voidTarget !== null} onOpenChange={(value) => !value && setVoidTarget(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{t("void")}</DialogTitle>
            </DialogHeader>
            <p className="text-xs text-muted-foreground">{t("voidHint")}</p>
            <Textarea
              label={t("voidReason")}
              rows={2}
              value={voidReason}
              onChange={(event) => setVoidReason(event.target.value)}
            />
            <DialogFooter>
              <Button variant="outline" onClick={() => setVoidTarget(null)}>
                {tCommon("cancel")}
              </Button>
              <Button
                variant="destructive"
                onClick={() => void submitVoid()}
                loading={voidRecord.isPending}
                disabled={voidReason.trim().length < 3}
              >
                {t("void")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}
