"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { CreditCard } from "lucide-react";
import { api } from "@/lib/api-client";
import {
  Avatar,
  Badge,
  Button,
  Pagination,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { formatDate } from "@/lib/format";

interface SubscriptionRow {
  id: string;
  userId: string;
  planId: string;
  planKey: string;
  planName: string;
  status: string;
  interval: "MONTH" | "YEAR";
  currencyCode: string;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  canceledAt: string | null;
  trialEndsAt: string | null;
  createdAt: string;
  user: {
    id: string;
    username: string;
    name: string | null;
    email: string;
    avatarUrl: string | null;
  };
}

const STATUSES = [undefined, "ACTIVE", "TRIALING", "PAST_DUE", "CANCELED"] as const;
const STATUS_VARIANT: Record<
  string,
  "success" | "warning" | "destructive" | "secondary" | "default"
> = {
  ACTIVE: "success",
  TRIALING: "default",
  PAST_DUE: "warning",
  UNPAID: "destructive",
  CANCELED: "secondary",
  INCOMPLETE: "secondary",
};

export default function AdminSubscriptionsPage() {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  const [status, setStatus] = useState<string | undefined>(undefined);
  const [page, setPage] = useState(1);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin", "subscriptions", page, status],
    queryFn: () =>
      api.getPage<SubscriptionRow>("/admin/subscriptions", {
        query: { page, pageSize: 25, status },
      }),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("subscriptions" as never) ?? "Subscriptions"}
        description={t("subscriptionsDesc")}
      />

      <div className="flex flex-wrap items-center gap-2">
        {STATUSES.map((s) => (
          <Button
            key={s ?? "all"}
            variant={status === s ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setStatus(s);
              setPage(1);
            }}
          >
            {s ?? t("all")}
          </Button>
        ))}
      </div>

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (data?.items.length ?? 0) === 0 ? (
        <EmptyState icon={CreditCard} title={t("noSubscriptions" as never) ?? "No subscriptions"} />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("user")}</TableHead>
                <TableHead>{tCommon("plan" as never) ?? "Plan"}</TableHead>
                <TableHead>{tCommon("status")}</TableHead>
                <TableHead>{t("interval")}</TableHead>
                <TableHead>{t("currentPeriodEnd")}</TableHead>
                <TableHead>{tCommon("date" as never) ?? "Date"}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data!.items.map((sub) => (
                <TableRow key={sub.id}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Avatar
                        src={sub.user.avatarUrl}
                        name={sub.user.name ?? sub.user.username}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {sub.user.name ?? sub.user.username}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">{sub.user.email}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <p className="font-medium">{sub.planName}</p>
                    <p className="text-xs text-muted-foreground">{sub.planKey}</p>
                  </TableCell>
                  <TableCell>
                    <Badge variant={STATUS_VARIANT[sub.status] ?? "secondary"}>
                      {sub.status}
                      {sub.cancelAtPeriodEnd ? " (cancels)" : ""}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="text-[10px]">
                      {sub.interval}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {sub.currentPeriodEnd ? formatDate(sub.currentPeriodEnd, locale) : "—"}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {formatDate(sub.createdAt, locale)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {data!.meta.totalPages > 1 && (
            <Pagination
              page={data!.meta.page}
              totalPages={data!.meta.totalPages}
              onPageChange={setPage}
            />
          )}
        </>
      )}
    </div>
  );
}
