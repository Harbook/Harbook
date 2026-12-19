"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertTriangle,
  BookOpen,
  Coins,
  FileMinus2,
  FileText,
  GitPullRequest,
  Search,
  Users,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/shared/error-state";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingState } from "@/components/shared/loading-state";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { Pagination } from "@/components/ui/pagination";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useDebounce } from "@/hooks/use-debounce";
import { formatCompact, formatCurrency, formatDate, formatRelativeTime } from "@/lib/format";
import { bpsToPercent } from "@/config/pricing";
import {
  useAdminCollaborationStats,
  useAdminRevenueDistributions,
  useAdminWithdrawals,
  useAdminWorkspaceDetail,
  useAdminWorkspaces,
} from "@/hooks/use-admin-collaboration";

type Tab = "overview" | "workspaces" | "withdrawals" | "revenue";

export default function AdminCollaborationPage() {
  const t = useTranslations("adminCollaboration");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const [tab, setTab] = useState<Tab>("overview");

  const tabs: Array<{ key: Tab; label: string }> = [
    { key: "overview", label: t("tabs.overview") },
    { key: "workspaces", label: t("tabs.workspaces") },
    { key: "withdrawals", label: t("tabs.withdrawals") },
    { key: "revenue", label: t("tabs.revenue") },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("subtitle")} />

      <p className="rounded-lg border bg-muted/30 p-3 text-xs leading-6 text-muted-foreground">
        {t("policy")}
      </p>

      <div role="tablist" aria-label={t("title")} className="flex gap-1 overflow-x-auto border-b">
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            onClick={() => setTab(item.key)}
            className={`-mb-px shrink-0 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              tab === item.key
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "overview" && <OverviewTab locale={locale} />}
      {tab === "workspaces" && <WorkspacesTab locale={locale} />}
      {tab === "withdrawals" && <WithdrawalsTab locale={locale} />}
      {tab === "revenue" && <RevenueTab locale={locale} />}
      <span className="sr-only">{tCommon("actions")}</span>
    </div>
  );
}

function OverviewTab({ locale }: { locale: string }) {
  const t = useTranslations("adminCollaboration");
  const stats = useAdminCollaborationStats();

  if (stats.isError) return <ErrorState onRetry={() => void stats.refetch()} />;
  const data = stats.data;

  const cards = [
    { key: "workspaces", label: t("stats.workspaces"), value: data?.workspaces, icon: Users },
    { key: "members", label: t("stats.members"), value: data?.activeMembers, icon: Users },
    {
      key: "openMrs",
      label: t("stats.openMergeRequests"),
      value: data?.openMergeRequests,
      icon: GitPullRequest,
    },
    {
      key: "merged",
      label: t("stats.merged"),
      value: data?.mergedMergeRequests,
      icon: GitPullRequest,
    },
    { key: "branches", label: t("stats.branches"), value: data?.activeBranches, icon: FileText },
    {
      key: "withdrawals",
      label: t("stats.withdrawals"),
      value: data?.pendingWithdrawals,
      icon: FileMinus2,
    },
    { key: "invites", label: t("stats.invitations"), value: data?.pendingInvitations, icon: Users },
    {
      key: "conflicts",
      label: t("stats.conflicts"),
      value: data?.unresolvedConflicts,
      icon: AlertTriangle,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.key}>
              <CardContent className="flex items-start justify-between gap-3 p-5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    {card.label}
                  </p>
                  <p className="mt-2 text-2xl font-bold tabular-nums">
                    {stats.isLoading ? (
                      <Skeleton className="h-7 w-16" />
                    ) : (
                      formatCompact(card.value ?? 0, locale)
                    )}
                  </p>
                </div>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary">
                  <Icon className="teal-text h-5 w-5" aria-hidden="true" />
                </span>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {(data?.failedDistributions ?? 0) > 0 && (
        <p className="flex items-start gap-2 rounded-lg border border-[hsl(var(--amber)/0.5)] bg-[hsl(var(--amber)/0.08)] p-3 text-xs">
          <AlertTriangle className="amber-text mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {t("failedDistributions", { count: data!.failedDistributions })}
        </p>
      )}

      <Card>
        <CardContent className="space-y-3 p-6">
          <h3 className="flex items-center gap-2 font-semibold">
            <Coins className="amber-text h-4 w-4" aria-hidden="true" />
            {t("distributedRevenue")}
          </h3>
          {(data?.revenue.length ?? 0) === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">{t("noRevenue")}</p>
          ) : (
            data!.revenue.map((row) => (
              <div
                key={row.currencyCode}
                className="flex items-center justify-between border-b border-dashed py-2 last:border-0"
              >
                <span className="text-sm text-muted-foreground">
                  {row.currencyCode} · {t("settlements", { count: row.distributions })}
                </span>
                <span className="teal-text text-sm font-semibold tabular-nums">
                  {formatCurrency(row.sharedCents, row.currencyCode, locale)}
                </span>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function WorkspacesTab({ locale }: { locale: string }) {
  const t = useTranslations("adminCollaboration");
  const tCommon = useTranslations("common");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [archived, setArchived] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const debounced = useDebounce(search, 300);

  const workspaces = useAdminWorkspaces({ page, q: debounced.trim(), archived });
  const detail = useAdminWorkspaceDetail(detailId);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder={tCommon("searchPlaceholder")}
            className="ps-9"
          />
        </div>
        <Button
          size="sm"
          variant={archived ? "outline" : "default"}
          onClick={() => {
            setArchived(false);
            setPage(1);
          }}
        >
          {t("active")}
        </Button>
        <Button
          size="sm"
          variant={archived ? "default" : "outline"}
          onClick={() => {
            setArchived(true);
            setPage(1);
          }}
        >
          {t("archived")}
        </Button>
      </div>

      {workspaces.isLoading ? (
        <LoadingState />
      ) : workspaces.isError ? (
        <ErrorState onRetry={() => void workspaces.refetch()} />
      ) : (workspaces.data?.items.length ?? 0) === 0 ? (
        <EmptyState icon={Users} title={t("noWorkspaces")} />
      ) : (
        <>
          <ul className="space-y-2">
            {workspaces.data!.items.map((workspace) => {
              const Icon = workspace.targetType === "BOOK" ? BookOpen : FileText;
              return (
                <li key={workspace.id}>
                  <Card className="ink-card-hover">
                    <CardContent className="flex flex-wrap items-center gap-3 p-4">
                      <Icon className="teal-text h-4 w-4 shrink-0" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          className="block truncate text-start font-medium hover:text-primary"
                          onClick={() => setDetailId(workspace.id)}
                        >
                          {workspace.content?.title ?? t("untitled")}
                        </button>
                        <p className="truncate text-[11px] text-muted-foreground">
                          {workspace.owner.name ?? workspace.owner.username} ·{" "}
                          {formatRelativeTime(workspace.updatedAt, locale)}
                        </p>
                      </div>
                      <Badge variant="outline" className="text-[10px] tabular-nums">
                        {workspace.memberCount} {t("membersShort")}
                      </Badge>
                      <Badge variant="outline" className="text-[10px] tabular-nums">
                        {workspace.mergeRequestCount} MR
                      </Badge>
                      {workspace.withdrawalCount > 0 && (
                        <Badge variant="warning" className="text-[10px] tabular-nums">
                          {workspace.withdrawalCount} {t("withdrawalsShort")}
                        </Badge>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => setDetailId(workspace.id)}>
                        {t("inspect")}
                      </Button>
                    </CardContent>
                  </Card>
                </li>
              );
            })}
          </ul>
          {(workspaces.data?.meta.totalPages ?? 1) > 1 && (
            <Pagination
              page={workspaces.data!.meta.page}
              totalPages={workspaces.data!.meta.totalPages}
              onPageChange={setPage}
            />
          )}
        </>
      )}

      <Dialog open={detailId !== null} onOpenChange={(open) => !open && setDetailId(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{detail.data?.workspace.content?.title ?? t("inspect")}</DialogTitle>
          </DialogHeader>
          {detail.isLoading ? (
            <LoadingState />
          ) : detail.isError ? (
            <ErrorState onRetry={() => void detail.refetch()} />
          ) : detail.data ? (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Badge variant="outline">{detail.data.workspace.targetType}</Badge>
                <Badge variant={detail.data.publicationApprovedAt ? "success" : "secondary"}>
                  {detail.data.publicationApprovedAt
                    ? t("publicationApproved")
                    : t("publicationNotApproved")}
                </Badge>
                {detail.data.workspace.content && (
                  <Button asChild size="sm" variant="outline">
                    <Link
                      href={
                        detail.data.workspace.targetType === "BOOK"
                          ? `/books/${detail.data.workspace.content.slug}`
                          : `/articles/${detail.data.workspace.content.slug}`
                      }
                    >
                      {t("viewContent")}
                    </Link>
                  </Button>
                )}
              </div>

              <section className="space-y-1">
                <h4 className="text-xs font-semibold uppercase text-muted-foreground">
                  {t("members")}
                </h4>
                <div className="flex flex-wrap gap-2">
                  {detail.data.members.map((member) => (
                    <Badge key={member.id} variant="outline" className="gap-1 text-[10px]">
                      <Avatar
                        src={member.user.avatarUrl}
                        name={member.user.name ?? member.user.username}
                        size="xs"
                      />
                      {member.user.name ?? member.user.username} ·{" "}
                      {member.customRole?.name ?? member.builtinRole}
                    </Badge>
                  ))}
                </div>
              </section>

              {detail.data.revenueRules.length > 0 && (
                <section className="space-y-1">
                  <h4 className="text-xs font-semibold uppercase text-muted-foreground">
                    {t("revenueRules")}
                  </h4>
                  {detail.data.revenueRules.map((rule) => (
                    <p key={rule.id} className="text-xs">
                      {rule.user.name ?? rule.user.username} · {bpsToPercent(rule.shareBps)}% ·{" "}
                      {rule.isActive ? t("active") : t("paused")}
                    </p>
                  ))}
                </section>
              )}

              {detail.data.mergeRequests.length > 0 && (
                <section className="space-y-1">
                  <h4 className="text-xs font-semibold uppercase text-muted-foreground">
                    {t("mergeRequests")}
                  </h4>
                  {detail.data.mergeRequests.slice(0, 8).map((request) => (
                    <p key={request.id} className="text-xs">
                      #{request.number} {request.title} · {request.status} · {request.approvals}/
                      {request.requiredApprovals}
                      {request.conflicts > 0 && ` · ${request.conflicts} ${t("conflictsShort")}`}
                    </p>
                  ))}
                </section>
              )}

              {detail.data.withdrawals.length > 0 && (
                <section className="space-y-1">
                  <h4 className="text-xs font-semibold uppercase text-muted-foreground">
                    {t("withdrawals")}
                  </h4>
                  {detail.data.withdrawals.slice(0, 8).map((request) => (
                    <p key={request.id} className="text-xs">
                      {request.targetSummary} · {request.status} · {request.requester.username}
                    </p>
                  ))}
                </section>
              )}

              <section className="space-y-1 border-t pt-3">
                <h4 className="text-xs font-semibold uppercase text-muted-foreground">
                  {t("activity")}
                </h4>
                {detail.data.activity.slice(0, 10).map((entry) => (
                  <p key={entry.id} className="text-[11px] text-muted-foreground">
                    {entry.actor?.name ?? entry.actor?.username ?? "—"} · {entry.type} ·{" "}
                    {formatRelativeTime(entry.createdAt, locale)}
                  </p>
                ))}
              </section>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function WithdrawalsTab({ locale }: { locale: string }) {
  const t = useTranslations("adminCollaboration");
  const [page, setPage] = useState(1);
  const withdrawals = useAdminWithdrawals(page);

  if (withdrawals.isLoading) return <LoadingState />;
  if (withdrawals.isError) return <ErrorState onRetry={() => void withdrawals.refetch()} />;
  const items = withdrawals.data?.items ?? [];
  if (items.length === 0) return <EmptyState icon={FileMinus2} title={t("noWithdrawals")} />;

  return (
    <div className="space-y-3">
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
                    {request.type}
                  </Badge>
                  <Badge
                    variant={request.status === "APPROVED" ? "success" : "warning"}
                    className="text-[10px]"
                  >
                    {request.status}
                  </Badge>
                  {request.mergedAtRequest && (
                    <Badge variant="secondary" className="text-[10px]">
                      {t("alreadyMerged")}
                    </Badge>
                  )}
                  <span className="ms-auto text-[11px] text-muted-foreground">
                    {formatDate(request.createdAt, locale)}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {request.projectTitle} · {request.targetSummary}
                </p>
                <p className="line-clamp-2 text-sm leading-6">{request.reason}</p>
                <Button asChild size="sm" variant="ghost">
                  <Link
                    href={`/collaboration/${request.workspaceId}?tab=withdrawals&request=${request.id}`}
                  >
                    {t("openWorkspace")}
                  </Link>
                </Button>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
      {(withdrawals.data?.meta.totalPages ?? 1) > 1 && (
        <Pagination
          page={withdrawals.data!.meta.page}
          totalPages={withdrawals.data!.meta.totalPages}
          onPageChange={setPage}
        />
      )}
    </div>
  );
}

function RevenueTab({ locale }: { locale: string }) {
  const t = useTranslations("adminCollaboration");
  const [page, setPage] = useState(1);
  const distributions = useAdminRevenueDistributions(page);

  if (distributions.isLoading) return <LoadingState />;
  if (distributions.isError) return <ErrorState onRetry={() => void distributions.refetch()} />;
  const items = distributions.data?.items ?? [];
  if (items.length === 0) return <EmptyState icon={Coins} title={t("noDistributions")} />;

  return (
    <div className="space-y-3">
      <ul className="space-y-2">
        {items.map((distribution) => (
          <li key={distribution.id}>
            <Card>
              <CardContent className="space-y-2 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs">{distribution.orderNumber}</span>
                  <Badge
                    variant={distribution.status === "DISTRIBUTED" ? "success" : "warning"}
                    className="text-[10px]"
                  >
                    {distribution.status}
                  </Badge>
                  <span className="teal-text ms-auto text-sm font-semibold tabular-nums">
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
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
      {(distributions.data?.meta.totalPages ?? 1) > 1 && (
        <Pagination
          page={distributions.data!.meta.page}
          totalPages={distributions.data!.meta.totalPages}
          onPageChange={setPage}
        />
      )}
    </div>
  );
}
