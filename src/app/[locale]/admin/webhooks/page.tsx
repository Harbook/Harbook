"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { RefreshCw, Webhook as WebhookIcon } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
// import {
//   Badge,
//   Button,
//   Card,
//   CardContent,
//   Pagination,
//   Table,
//   TableBody,
//   TableCell,
//   TableHead,
//   TableHeader,
//   TableRow,
// } from "@/components/ui";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { useToast } from "@/hooks/use-toast";
import { formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { Card, CardContent } from "@/components/ui/card";

interface WebhookEvent {
  id: string;
  provider: string;
  eventId: string;
  type: string;
  status: string;
  error: string | null;
  createdAt: string;
  processedAt: string | null;
}

const STATUS_VARIANT: Record<string, "success" | "warning" | "destructive" | "secondary"> = {
  PENDING: "warning",
  PROCESSED: "success",
  FAILED: "destructive",
  IGNORED: "secondary",
};

export default function AdminWebhooksPage() {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [status, setStatus] = useState<string | undefined>(undefined);
  const [page, setPage] = useState(1);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin", "webhooks", page, status],
    queryFn: () =>
      api.getPage<WebhookEvent>("/admin/webhooks", {
        query: { page, pageSize: 25, status },
      }),
  });

  const retry = useMutation({
    mutationFn: (id: string) => api.post(`/admin/webhooks/${id}/retry`, {}),
    onSuccess: () => {
      toast.success(tCommon("webhookRetried"));
      void queryClient.invalidateQueries({ queryKey: ["admin", "webhooks"] });
    },
    onError: (error) =>
      toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined),
  });

  return (
    <div className="space-y-6">
      <PageHeader title={tCommon("webhooks")} description={tCommon("webhooksDesc")} />

      <div className="flex flex-wrap items-center gap-2">
        {[undefined, "PENDING", "PROCESSED", "FAILED", "IGNORED"].map((s) => (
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
        <EmptyState icon={WebhookIcon} title={t("noWebhooks")} description={t("noWebhooksDesc")} />
      ) : (
        <>
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{tCommon("provider")}</TableHead>
                    <TableHead>{tCommon("eventType")}</TableHead>
                    <TableHead>{tCommon("status")}</TableHead>
                    <TableHead>{tCommon("receivedAt")}</TableHead>
                    <TableHead className="text-end">{tCommon("actions")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data!.items.map((event) => (
                    <TableRow key={event.id}>
                      <TableCell>
                        <Badge variant="secondary">{event.provider}</Badge>
                      </TableCell>
                      <TableCell>
                        <p className="font-medium">{event.type}</p>
                        <p className="font-mono text-xs text-muted-foreground">
                          {event.eventId.slice(0, 12)}…
                        </p>
                        {event.error && (
                          <p className="mt-1 text-xs text-destructive">{event.error}</p>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant={STATUS_VARIANT[event.status] ?? "secondary"}>
                          {event.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {formatDate(event.createdAt, locale)}
                      </TableCell>
                      <TableCell className="text-end">
                        {event.status === "FAILED" && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => retry.mutate(event.id)}
                            loading={retry.isPending && retry.variables === event.id}
                          >
                            <RefreshCw className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                            {tCommon("retry")}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
          {/* `data?.meta` narrows `data` for the subsequent property accesses */}
          {data?.meta && data.meta.totalPages > 1 && (
            <Pagination
              page={data.meta.page}
              totalPages={data.meta.totalPages}
              onPageChange={setPage}
            />
          )}
        </>
      )}
    </div>
  );
}
