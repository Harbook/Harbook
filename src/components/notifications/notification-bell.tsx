"use client";

import { useEffect, useState } from "react";
import { Bell as BellIcon, Check, CheckCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useNotificationsPusher } from "@/hooks/use-notifications-pusher";
import { useToast } from "@/hooks/use-toast";
import { api, ApiClientError } from "@/lib/api-client";
import { formatRelativeTime } from "@/lib/format";
import type { NotificationRecord } from "@/server/notifications/notification.service";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "../ui/dropdown";
import { usePresenceHeartbeat } from "@/hooks/use-presence";

export function NotificationBell() {
  const t = useTranslations();
  const tCommon = useTranslations("common");
  const toast = useToast();
  const [open, setOpen] = useState(false);
  usePresenceHeartbeat();

  const { unreadCount, latestBatch, connected } = useNotificationsPusher({
    onNotification: (notification) => {
      if (typeof document !== "undefined" && document.hidden) {
        toast.info(notification.title, notification.body ?? undefined);
      }
    },
  });

  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const result = await api.get<{ notifications: NotificationRecord[] }>(
          "/notifications",
          { query: { pageSize: 8 } },
        );
        if (!cancelled) setNotifications(result.notifications);
      } catch {
        // Silent fail — bell still shows unread count from Pusher.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (latestBatch.length === 0) return;
    setNotifications((prev) => {
      const byId = new Map(prev.map((n) => [n.id, n]));
      for (const n of latestBatch) byId.set(n.id, n);
      return Array.from(byId.values()).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
    });
  }, [latestBatch]);

  const markRead = async (id: string) => {
    try {
      await api.patch(`/notifications/${id}`, {});
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)),
      );
    } catch (error) {
      toast.error(
        t("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    }
  };

  const markAllRead = async () => {
    try {
      await api.post("/notifications", {});
      setNotifications((prev) => prev.map((n) => ({ ...n, readAt: new Date().toISOString() })));
    } catch (error) {
      toast.error(
        t("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    }
  };

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative h-9 w-9"
          aria-label={t("nav.notifications")}
        >
          <BellIcon className="h-4 w-4" aria-hidden="true" />
          {unreadCount > 0 && (
            <span className="absolute -end-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[hsl(var(--vermillion))] px-1 text-[10px] font-bold text-[hsl(var(--destructive-foreground))]">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
          {!connected && (
            <span className="absolute end-0 top-0 h-2 w-2 rounded-full bg-muted-foreground" />
          )}
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-80 p-0" sideOffset={8}>
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h3 className="text-sm font-semibold">{t("nav.notifications")}</h3>
          <button
            type="button"
            onClick={() => void markAllRead()}
            disabled={unreadCount === 0}
            className="inline-flex items-center gap-1 text-xs text-primary disabled:opacity-50"
          >
            <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {tCommon("markAllRead")}
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto">
          {notifications.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              {t("notifications.empty")}
            </div>
          ) : (
            <ul className="divide-y">
              {notifications.slice(0, 8).map((notification) => (
                <NotificationItem
                  key={notification.id}
                  notification={notification}
                  onMarkRead={() => void markRead(notification.id)}
                />
              ))}
            </ul>
          )}
        </div>

        <div className="border-t p-2">
          <Link
            href="/notifications"
            onClick={() => setOpen(false)}
            className="block rounded-md px-3 py-2 text-center text-xs font-medium text-primary hover:bg-accent"
          >
            {tCommon("viewAll")}
          </Link>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function NotificationItem({
  notification,
  onMarkRead,
}: {
  notification: NotificationRecord;
  onMarkRead(): void;
}) {
  const tCommon = useTranslations("common");
  const unread = !notification.readAt;
  const href = notificationHref(notification);

  const content = (
    <div className={cn("flex items-start gap-3 px-4 py-3", unread && "bg-[hsl(var(--amber)/0.08)]")}>
      <span className="mt-1 flex h-2 w-2 shrink-0">
        {unread && <span className="h-2 w-2 rounded-full bg-[hsl(var(--vermillion))]" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium leading-tight">{notification.title}</p>
        {notification.body && (
          <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">{notification.body}</p>
        )}
        <p className="mt-1 text-[11px] text-muted-foreground">
          {formatRelativeTime(notification.createdAt)}
        </p>
      </div>
      {unread && (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onMarkRead();
          }}
          className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          aria-label={tCommon("markRead")}
        >
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );

  if (href) {
    return (
      <li>
        <Link href={href} onClick={unread ? onMarkRead : undefined} className="block">
          {content}
        </Link>
      </li>
    );
  }

  return <li>{content}</li>;
}

function notificationHref(notification: NotificationRecord): string | null {
  const data = notification.data ?? {};
  const targetId = typeof data.targetId === "string" ? data.targetId : null;
  const targetType = typeof data.targetType === "string" ? data.targetType : null;

  // Post likes/comments/replies link straight to the post permalink.
  if (targetType === "POST" && targetId) return `/posts/${targetId}`;

  // Story replies/reactions link to the conversation or the story
  if (notification.type === "story_reply" && typeof data.conversationId === "string") {
    return `/messages/${data.conversationId}`;
  }
  if (notification.type === "story_reaction" && typeof data.storyId === "string") {
    return `/stories/${data.storyId}`;
  }

  // Message notifications link to the conversation
  if (notification.type === "message" && typeof data.conversationId === "string") {
    return `/messages/${data.conversationId}`;
  }

  switch (notification.type) {
    case "follow":
      return typeof data.followerUsername === "string" ? `/authors/${data.followerUsername}` : null;
    case "sale":
      return "/earnings";
    case "payout_approved":
    case "payout_rejected":
      return "/wallet/payouts";
    case "like":
    case "comment":
    case "new_chapter":
      return typeof data.contentSlug === "string"
        ? data.contentType === "BOOK"
          ? `/books/${data.contentSlug}`
          : `/articles/${data.contentSlug}`
        : null;
    default:
      return null;
  }
}