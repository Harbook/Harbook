"use client";

import { useLocale, useTranslations } from "next-intl";
import { MessageSquare } from "lucide-react";
import { Avatar, Spinner } from "@/components/ui";
import { EmptyState } from "@/components/shared/empty-state";
import { formatRelativeTime } from "@/lib/format";
import { cn, truncate } from "@/lib/utils";
import type { ConversationSummary } from "@/server/messaging/conversation.service";

export interface ConversationListProps {
  conversations: ConversationSummary[];
  activeId: string | null;
  viewerId: string;
  loading?: boolean;
  /** CHANGE (presence): ids currently online — rendered as a green dot. */
  onlineIds?: Set<string>;
  onSelect(id: string): void;
}

export function ConversationList({
  conversations,
  activeId,
  viewerId,
  loading = false,
  onlineIds,
  onSelect,
}: ConversationListProps) {
  const t = useTranslations("messages");
  const locale = useLocale();

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Spinner size="lg" />
      </div>
    );
  }

  if (conversations.length === 0) {
    return (
      <EmptyState
        icon={MessageSquare}
        title={t("empty")}
        description={t("emptyDesc")}
        className="py-10"
      />
    );
  }

  return (
    <ul>
      {conversations.map((conversation) => {
        const other = conversation.other;
        const active = conversation.id === activeId;
        const mineLast = conversation.lastMessage?.senderId === viewerId;
        const unread = conversation.unreadCount > 0 && !active;
        const online = other ? (onlineIds?.has(other.id) ?? false) : false;

        return (
          <li key={conversation.id}>
            <button
              type="button"
              onClick={() => onSelect(conversation.id)}
              className={cn(
                "flex w-full items-center gap-3 px-4 py-3 text-start transition-colors",
                active ? "bg-primary/10" : "hover:bg-accent",
              )}
            >
              <div className="relative shrink-0">
                <Avatar
                  src={other?.avatarUrl ?? null}
                  name={other?.name ?? other?.username ?? "?"}
                  size="md"
                />
                {/* CHANGE (presence): online dot sits at the bottom corner so
                    it never collides with the unread badge at the top. */}
                {online && (
                  <span
                    className="absolute bottom-0 end-0 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-card"
                    aria-label={t("activeNow", { defaultValue: "Active now" })}
                  />
                )}
                {unread && (
                  <span className="absolute -end-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[hsl(var(--teal))] px-1.5 text-[10px] font-bold text-white ring-2 ring-card">
                    {conversation.unreadCount > 99 ? "99+" : conversation.unreadCount}
                  </span>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p
                    className={cn(
                      "truncate text-sm",
                      active
                        ? "font-semibold text-primary"
                        : unread
                          ? "font-semibold"
                          : "font-medium",
                    )}
                  >
                    {other?.name ?? other?.username ?? t("unknownUser")}
                  </p>
                  {conversation.lastMessage && (
                    <span
                      className={cn(
                        "shrink-0 text-[11px]",
                        unread ? "text-primary" : "text-muted-foreground",
                      )}
                    >
                      {formatRelativeTime(conversation.lastMessage.createdAt, locale)}
                    </span>
                  )}
                </div>
                <p
                  className={cn(
                    "mt-0.5 truncate text-xs",
                    unread ? "font-medium text-foreground" : "text-muted-foreground",
                  )}
                >
                  {conversation.lastMessage
                    ? `${mineLast ? `${t("you")}: ` : ""}${truncate(conversation.lastMessage.body, 60)}`
                    : t("noMessages")}
                </p>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
