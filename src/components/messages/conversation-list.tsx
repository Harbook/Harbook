"use client";

import { useLocale, useTranslations } from "next-intl";
import { MessageSquare } from "lucide-react";
import { Avatar, Badge, Spinner } from "@/components/ui";
import { EmptyState } from "@/components/shared/empty-state";
import { formatRelativeTime } from "@/lib/format";
import { cn, truncate } from "@/lib/utils";
import type { ConversationSummary } from "@/server/messaging/conversation.service";

export interface ConversationListProps {
  conversations: ConversationSummary[];
  activeId: string | null;
  viewerId: string;
  loading?: boolean;
  onSelect(id: string): void;
}

export function ConversationList({
  conversations,
  activeId,
  viewerId,
  loading = false,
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
    <ul className="divide-y">
      {conversations.map((conversation) => {
        const other = conversation.other;
        const active = conversation.id === activeId;
        const mineLast = conversation.lastMessage?.senderId === viewerId;

        return (
          <li key={conversation.id}>
            <button
              type="button"
              onClick={() => onSelect(conversation.id)}
              className={cn(
                "flex w-full items-start gap-3 px-4 py-3 text-start transition-colors",
                active ? "bg-primary/10" : "hover:bg-accent",
              )}
            >
              <Avatar
                src={other?.avatarUrl ?? null}
                name={other?.name ?? other?.username ?? "?"}
                size="md"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p
                    className={cn(
                      "truncate text-sm",
                      active ? "font-semibold text-primary" : "font-medium",
                    )}
                  >
                    {other?.name ?? other?.username ?? t("unknownUser")}
                  </p>
                  {conversation.lastMessage && (
                    <span className="shrink-0 text-[11px] text-muted-foreground">
                      {formatRelativeTime(conversation.lastMessage.createdAt, locale)}
                    </span>
                  )}
                </div>
                <div className="mt-0.5 flex items-center justify-between gap-2">
                  <p className="truncate text-xs text-muted-foreground">
                    {conversation.lastMessage
                      ? `${mineLast ? `${t("you")}: ` : ""}${truncate(conversation.lastMessage.body, 60)}`
                      : t("noMessages")}
                  </p>
                  {conversation.unreadCount > 0 && (
                    <Badge className="h-5 min-w-5 shrink-0 justify-center px-1.5 text-[10px]">
                      {conversation.unreadCount > 99 ? "99+" : conversation.unreadCount}
                    </Badge>
                  )}
                </div>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
