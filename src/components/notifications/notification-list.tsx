"use client";

import { useTranslations } from "next-intl";
import { Check, Mail, MessageSquare, UserPlus } from "lucide-react";
import { Link } from "@/i18n/navigation";
// import { Badge } from "@/components/ui";
import { formatRelativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { NotificationRecord } from "@/server/notifications/notification.service";
import { Badge } from "../ui/badge";

export interface NotificationListProps {
  notifications: NotificationRecord[];
  onMarkRead(id: string): void;
  emptyMessage?: string;
}

const TYPE_ICON: Record<string, typeof UserPlus> = {
  follow: UserPlus,
  like: MessageSquare,
  comment: MessageSquare,
  sale: Mail,
  payout_approved: Mail,
  payout_rejected: Mail,
};

const TYPE_VARIANT: Record<
  string,
  "success" | "destructive" | "warning" | "default" | "secondary"
> = {
  sale: "success",
  payout_approved: "success",
  payout_rejected: "destructive",
  follow: "default",
  comment: "secondary",
};

export function NotificationList({
  notifications,
  onMarkRead,
  emptyMessage,
}: NotificationListProps) {
  const t = useTranslations();
  const tCommon = useTranslations("common");

  if (notifications.length === 0) {
    return (
      <div className="py-16 text-center text-sm text-muted-foreground">
        {emptyMessage ?? t("notifications.empty")}
      </div>
    );
  }

  return (
    <ul className="divide-y rounded-lg border bg-card">
      {notifications.map((notification) => {
        const unread = !notification.readAt;
        const Icon = TYPE_ICON[notification.type] ?? Mail;
        const href = notificationHref(notification);

        const content = (
          <div
            className={cn(
              "flex items-start gap-4 p-4 transition-colors",
              unread && "bg-[hsl(var(--amber)/0.08)]",
            )}
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="text-sm font-medium leading-tight">{notification.title}</p>
                <Badge
                  variant={TYPE_VARIANT[notification.type] ?? "secondary"}
                  className="text-[10px]"
                >
                  {notification.type.replace(/_/g, " ")}
                </Badge>
              </div>
              {notification.body && (
                <p className="mt-1 text-sm text-muted-foreground">{notification.body}</p>
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                {formatRelativeTime(notification.createdAt)}
              </p>
            </div>

            {unread && (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onMarkRead(notification.id);
                }}
                className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                aria-label={tCommon("markRead")}
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        );

        return (
          <li key={notification.id}>
            {href ? (
              <Link href={href} onClick={unread ? () => onMarkRead(notification.id) : undefined}>
                {content}
              </Link>
            ) : (
              content
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * CHANGE (social-home): likes/comments on POSTS carry no `contentSlug`, so the
 * old slug-based branch returned null and the notification was not clickable.
 * We now resolve POST notifications through the polymorphic `targetType` +
 * `targetId` pair written by like.service / comment.service.
 * Kept identical to the resolver in notification-bell.tsx on purpose.
 */
function notificationHref(notification: NotificationRecord): string | null {
  const data = notification.data ?? {};
  const targetId = typeof data.targetId === "string" ? data.targetId : null;
  const targetType = typeof data.targetType === "string" ? data.targetType : null;

  // Post likes/comments/replies link straight to the post permalink.
  if (targetType === "POST" && targetId) return `/posts/${targetId}`;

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
