"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Coins, Percent, Plus, RefreshCw, Trash2 } from "lucide-react";
import { ApiClientError } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency, formatDate } from "@/lib/format";
import { bpsToPercent } from "@/config/pricing";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingState } from "@/components/shared/loading-state";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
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
import type { MemberOverview } from "@/hooks/use-collaboration";
import {
  useDeleteRevenueRule,
  useDistributeRevenue,
  useRevenueDistributions,
  useRevenueRules,
  useUpsertRevenueRule,
} from "@/hooks/use-collaboration-revenue";

export interface RevenuePanelProps {
  workspaceId: string;
  overview: MemberOverview;
}

export function RevenuePanel({ workspaceId, overview }: RevenuePanelProps) {
  const t = useTranslations("collaboration.revenue");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();

  const rules = useRevenueRules(workspaceId);
  const distributions = useRevenueDistributions(workspaceId);
  const upsert = useUpsertRevenueRule(workspaceId);
  const remove = useDeleteRevenueRule(workspaceId);
  const distribute = useDistributeRevenue(workspaceId);

  const [open, setOpen] = useState(false);
  const [userId, setUserId] = useState("");
  const [percent, setPercent] = useState("10");
  const [note, setNote] = useState("");

  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  if (rules.isLoading) return <LoadingState />;
  const data = rules.data;
  if (!data) return null;

  const candidates = overview.members.filter((member) => member.user.id !== data.sellerId);
  const shareBps = Math.round(Number(percent) * 100);
  const validShare = Number.isFinite(shareBps) && shareBps > 0 && shareBps <= data.remainingBps;

  const submit = async () => {
    try {
      await upsert.mutateAsync({
        userId,
        shareBps,
        isActive: true,
        note: note.trim() || undefined,
      });
      toast.success(t("ruleSaved"));
      setOpen(false);
      setUserId("");
      setPercent("10");
      setNote("");
    } catch (error) {
      onError(error);
    }
  };

  const runDistribute = async () => {
    try {
      const result = await distribute.mutateAsync();
      toast.success(t("distributedToast", { count: result.distributed, scanned: result.scanned }));
    } catch (error) {
      onError(error);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="ink-card grain overflow-hidden">
        <div className="h-1.5 bg-gradient-to-r from-[hsl(var(--teal))] via-[hsl(var(--ink))] to-[hsl(var(--amber))]" />
        <CardContent className="space-y-3 p-6">
          <div className="flex flex-wrap items-center gap-2">
            <Coins className="teal-text h-4 w-4" aria-hidden="true" />
            <h2 className="text-sm font-semibold">{t("title")}</h2>
            <Badge variant="outline" className="tabular-nums">
              {bpsToPercent(data.totalBps)}% {t("allocated")}
            </Badge>
            <Badge variant="secondary" className="tabular-nums">
              {bpsToPercent(data.remainingBps)}% {t("authorKeeps")}
            </Badge>
          </div>
          <p className="text-xs leading-6 text-muted-foreground">{t("policy")}</p>
          <p className="text-xs text-muted-foreground">
            {t("merchant")}:{" "}
            <span className="font-medium">{data.seller?.name ?? data.seller?.username ?? "—"}</span>
          </p>
          {data.canManage && (
            <div className="flex flex-wrap gap-2 border-t pt-3">
              <Button size="sm" onClick={() => setOpen(true)} disabled={data.remainingBps <= 0}>
                <Plus className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                {t("addRule")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void runDistribute()}
                loading={distribute.isPending}
              >
                <RefreshCw className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                {t("distributeNow")}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-3 p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Percent className="amber-text h-4 w-4" aria-hidden="true" />
            {t("rules")}
          </h3>
          {data.rules.length === 0 ? (
            <EmptyState icon={Percent} title={t("noRules")} description={t("noRulesDesc")} />
          ) : (
            <ul className="space-y-2">
              {data.rules.map((rule) => (
                <li
                  key={rule.id}
                  className="flex flex-wrap items-center gap-3 rounded-lg border p-3"
                >
                  <Avatar
                    src={rule.user.avatarUrl}
                    name={rule.user.name ?? rule.user.username}
                    size="xs"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium">
                      {rule.user.name ?? rule.user.username}
                    </p>
                    {rule.note && (
                      <p className="truncate text-[11px] text-muted-foreground">{rule.note}</p>
                    )}
                  </div>
                  <Badge variant="outline" className="tabular-nums">
                    {bpsToPercent(rule.shareBps)}%
                  </Badge>
                  {data.canManage ? (
                    <>
                      <Switch
                        label={t("active")}
                        checked={rule.isActive}
                        onCheckedChange={(value) =>
                          upsert.mutate(
                            {
                              userId: rule.user.id,
                              shareBps: rule.shareBps,
                              isActive: value,
                              note: rule.note ?? undefined,
                            },
                            { onError },
                          )
                        }
                      />
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 text-destructive"
                        aria-label={tCommon("delete")}
                        onClick={() => remove.mutate(rule.id, { onError })}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </>
                  ) : (
                    <Badge
                      variant={rule.isActive ? "success" : "secondary"}
                      className="text-[10px]"
                    >
                      {rule.isActive ? t("active") : t("inactive")}
                    </Badge>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-3 p-5">
          <h3 className="text-sm font-semibold">{t("distributions")}</h3>
          {(distributions.data?.length ?? 0) === 0 ? (
            <EmptyState
              icon={Coins}
              title={t("noDistributions")}
              description={t("noDistributionsDesc")}
            />
          ) : (
            <ul className="space-y-2">
              {(distributions.data ?? []).map((distribution) => (
                <li key={distribution.id} className="space-y-2 rounded-lg border p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs">{distribution.orderNumber}</span>
                    <Badge
                      variant={distribution.status === "DISTRIBUTED" ? "success" : "warning"}
                      className="text-[10px]"
                    >
                      {t(`status.${distribution.status}`)}
                    </Badge>
                    <span className="teal-text ms-auto text-xs font-semibold tabular-nums">
                      {formatCurrency(distribution.sharedCents, distribution.currencyCode, locale)}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {t("netOf", {
                      net: formatCurrency(distribution.netCents, distribution.currencyCode, locale),
                    })}
                    {distribution.distributedAt &&
                      ` · ${formatDate(distribution.distributedAt, locale)}`}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {distribution.payouts.map((payout) => (
                      <Badge
                        key={payout.id}
                        variant="outline"
                        className="gap-1 text-[10px] tabular-nums"
                      >
                        <Avatar
                          src={payout.user.avatarUrl}
                          name={payout.user.name ?? payout.user.username}
                          size="xs"
                        />
                        {payout.user.name ?? payout.user.username} ·{" "}
                        {formatCurrency(payout.amountCents, distribution.currencyCode, locale)}
                      </Badge>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("addRule")}</DialogTitle>
          </DialogHeader>
          <Select value={userId} onValueChange={setUserId}>
            <SelectTrigger label={t("recipient")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {candidates.map((member) => (
                <SelectItem key={member.user.id} value={member.user.id}>
                  {member.user.name ?? member.user.username}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            label={t("percent")}
            hint={t("percentHint", { max: bpsToPercent(data.remainingBps) })}
            type="number"
            min="0.01"
            max="100"
            step="0.01"
            value={percent}
            onChange={(event) => setPercent(event.target.value)}
          />
          <Input label={t("note")} value={note} onChange={(event) => setNote(event.target.value)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {tCommon("cancel")}
            </Button>
            <Button
              onClick={() => void submit()}
              loading={upsert.isPending}
              disabled={!userId || !validShare}
            >
              {tCommon("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
