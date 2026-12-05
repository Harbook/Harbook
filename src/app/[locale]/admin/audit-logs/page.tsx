"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { History, Search } from "lucide-react";
import { api } from "@/lib/api-client";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  Input,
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
import { ErrorState } from "@/components/shared/error-state";
import { LoadingState } from "@/components/shared/loading-state";
import { useDebounce } from "@/hooks/use-debounce";
import { formatDate } from "@/lib/format";

interface AuditLogRow {
  id: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  metadata: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
  actor: { id: string; username: string; name: string | null; avatarUrl: string | null } | null;
}

export default function AdminAuditLogsPage() {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState<string | undefined>(undefined);
  const [page, setPage] = useState(1);
  const debounced = useDebounce(search, 300);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin", "audit-logs", page, actionFilter, debounced],
    queryFn: () =>
      api.getPage<AuditLogRow>("/admin/audit-logs", {
        query: { page, pageSize: 25, action: actionFilter, targetType: debounced || undefined },
      }),
  });

  const commonActions = [
    "user.suspended",
    "user.reinstated",
    "user.role_changed",
    "branding.updated",
    "settings.updated",
    "plan.created",
    "plan.updated",
    "plan.deleted",
    "gateway.created",
    "gateway.credentials_updated",
    "payout.approved",
    "payout.rejected",
    "report.resolved",
    "dmca.resolved",
  ];

  return (
    <div className="space-y-6">
      <PageHeader title={t("auditLogs")} description={t("auditLogsDesc")} />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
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
            placeholder={t("auditLogs.searchPlaceholder")}
            className="ps-9"
          />
        </div>
        {[undefined, ...commonActions].map((action) => (
          <Button
            key={action ?? "all"}
            variant={actionFilter === action ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setActionFilter(action);
              setPage(1);
            }}
          >
            {action ?? tCommon("viewAll")}
          </Button>
        ))}
      </div>

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (data?.items.length ?? 0) === 0 ? (
        <EmptyState
          icon={History}
          title={t("auditLogs.empty")}
          description={t("auditLogs.emptyDesc")}
        />
      ) : (
        <>
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{tCommon("date") ?? "Date"}</TableHead>
                    <TableHead>{t("auditLogs.actor")}</TableHead>
                    <TableHead>{t("auditLogs.action")}</TableHead>
                    <TableHead>{t("auditLogs.target")}</TableHead>
                    <TableHead>{t("auditLogs.details")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data!.items.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatDate(row.createdAt, locale)}
                      </TableCell>
                      <TableCell>
                        {row.actor ? (
                          <div className="flex items-center gap-2">
                            <Avatar
                              src={row.actor.avatarUrl}
                              name={row.actor.name ?? row.actor.username}
                              size="sm"
                            />
                            <span className="text-sm">{row.actor.name ?? row.actor.username}</span>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">system</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {row.action}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {row.targetType}
                        {row.targetId ? ` · ${row.targetId.slice(0, 8)}` : ""}
                      </TableCell>
                      <TableCell>
                        {row.metadata && Object.keys(row.metadata).length > 0 ? (
                          <pre className="max-h-20 max-w-xs overflow-auto whitespace-pre-wrap rounded bg-muted p-2 text-[10px]">
                            {JSON.stringify(row.metadata, null, 2)}
                          </pre>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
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
