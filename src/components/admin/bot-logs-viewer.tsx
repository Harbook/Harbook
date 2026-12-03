"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Bot, Search } from "lucide-react";
import { api } from "@/lib/api-client";
import {
  Badge,
  Button,
  Input,
  Pagination,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
// import { Badge } from "@/components/ui/badge";
// import { Button } from "@/components/ui/button";
// import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { formatDate } from "@/lib/format";

interface BotLog {
  id: string;
  action: string;
  prNumber: number;
  status: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export function BotLogsViewer() {
  const t = useTranslations("admin.bot");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  const [action, setAction] = useState<string | undefined>(undefined);
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [page, setPage] = useState(1);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin", "bot", "logs", page, action, status],
    queryFn: () =>
      api.getPage<BotLog>("/admin/bot/logs", {
        query: { page, pageSize: 25, action, status },
      }),
  });

  const statusVariant: Record<string, "success" | "warning" | "destructive" | "secondary"> = {
    PROCESSING: "warning",
    COMPLETED: "success",
    FAILED: "destructive",
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input placeholder={t("searchLogs")} className="ps-9" />
        </div>
        {[undefined, "PR_REVIEW", "AUTO_MERGE"].map((a) => (
          <Button
            key={a ?? "all"}
            variant={action === a ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setAction(a);
              setPage(1);
            }}
          >
            {a ?? tCommon("viewAll")}
          </Button>
        ))}
      </div>

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (data?.items.length ?? 0) === 0 ? (
        <EmptyState icon={Bot} title={t("noLogs")} description={t("noLogsDesc")} />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{tCommon("date")}</TableHead>
                <TableHead>{t("action")}</TableHead>
                <TableHead>PR #</TableHead>
                <TableHead>{tCommon("status")}</TableHead>
                <TableHead>{t("details")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data!.items.map((log) => (
                <TableRow key={log.id}>
                  <TableCell className="text-sm text-muted-foreground">
                    {formatDate(log.createdAt, locale)}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{log.action}</Badge>
                  </TableCell>
                  <TableCell className="font-mono text-xs">#{log.prNumber}</TableCell>
                  <TableCell>
                    <Badge variant={statusVariant[log.status] ?? "secondary"}>{log.status}</Badge>
                  </TableCell>
                  <TableCell className="max-w-xs truncate text-xs text-muted-foreground">
                    {JSON.stringify(log.metadata).slice(0, 100)}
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
