"use client";

import { useLocale, useTranslations } from "next-intl";
import { Avatar } from "@/components/ui";
import { formatRelativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";

interface Message {
  id: string;
  body: string;
  createdAt: string;
  sender: {
    id: string;
    username: string;
    name: string | null;
    avatarUrl: string | null;
  };
  mine: boolean;
}

interface MessageBubbleProps {
  message: Message;
  currentUserId: string;
}

export function MessageBubble({ message, currentUserId }: MessageBubbleProps) {
  const t = useTranslations("messages");
  const locale = useLocale();
  const mine = message.mine || message.sender.id === currentUserId;

  return (
    <div
      className={cn(
        "flex items-end gap-2",
        mine ? "flex-row-reverse" : "flex-row",
      )}
    >
      <Avatar
        src={message.sender.avatarUrl}
        name={message.sender.name ?? message.sender.username}
        size="sm"
        className="h-8 w-8 shrink-0"
      />
      <div
        className={cn(
          "max-w-[70%] space-y-1",
          mine ? "items-end text-end" : "items-start",
        )}
      >
        <div
          className={cn(
            "rounded-2xl px-4 py-2.5 text-sm",
            mine
              ? "bg-primary text-primary-foreground"
              : "bg-muted text-foreground",
          )}
        >
          <p className="whitespace-pre-wrap break-words">{message.body}</p>
        </div>
        <p className="px-1 text-[10px] text-muted-foreground tabular-nums">
          {formatRelativeTime(message.createdAt, locale)}
        </p>
      </div>
    </div>
  );
}