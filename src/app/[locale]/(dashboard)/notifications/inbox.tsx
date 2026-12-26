"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { api, ApiClientError } from "@/lib/api-client";
import { PageHeader } from "@/components/shared/page-header";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { NotificationList } from "@/components/notifications/notification-list";
import { useToast } from "@/hooks/use-toast";
import type {
  NotificationRecord,
  NotificationType,
} from "@/server/notifications/notification.service";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";

const TYPES: Array<NotificationType | "all"> = [
  "all",
  "follow",
  "like",
  "comment",
  "story_reply",
  "story_reaction",
  "message",
  "sale",
  "payout_approved",
  "payout_rejected",
  "new_chapter",
  "collaboration",
  "contribution_request",
  "contribution_approved",
  "contribution_rejected",
  "system",
];

/**
 * The notifications inbox UI. Extracted from the original page so the page
 * itself can be a server component that guards access before rendering.
 */
export function NotificationsInbox() {
  const t = useTranslations("notifications");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const queryClient = useQueryClient();

  const [type, setType] = useState<NotificationType | "all">("all");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["notifications", page, type, unreadOnly],
    queryFn: () =>
      api.get<{
        notifications: NotificationRecord[];
        meta: { totalPages: number; total: number; page: number };
      }>("/notifications", {
        query: {
          page,
          pageSize: 20,
          type: type === "all" ? undefined : type,
          unreadOnly: unreadOnly || undefined,
        },
      }),
  });

  const markRead = async (id: string) => {
    try {
      await api.patch(`/notifications/${id}`, {});
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
    } catch (error) {
      toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined);
    }
  };

  const markAllRead = async () => {
    try {
      await api.post("/notifications", {});
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
      toast.success(t("allMarkedRead"));
    } catch (error) {
      toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          <Button variant="outline" size="sm" onClick={() => void markAllRead()}>
            {t("markAllRead")}
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant={unreadOnly ? "default" : "outline"}
          size="sm"
          onClick={() => {
            setUnreadOnly((v) => !v);
            setPage(1);
          }}
        >
          {t("unreadOnly")}
        </Button>
        <span className="mx-1 hidden h-5 w-px bg-border sm:block" aria-hidden="true" />
        {TYPES.map((typeKey) => (
          <Button
            key={typeKey}
            variant={type === typeKey ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setType(typeKey);
              setPage(1);
            }}
          >
            {typeKey === "all" ? t("all") : t(typeKey)}
          </Button>
        ))}
      </div>

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (
        <>
          <NotificationList
            notifications={data?.notifications ?? []}
            onMarkRead={(id) => void markRead(id)}
            emptyMessage={t("empty")}
          />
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
