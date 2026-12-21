"use client";

import { useEffect, useMemo, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { ArrowLeft, BellOff, Trash2 } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import { Avatar, Button, Spinner } from "@/components/ui";
import { ErrorState } from "@/components/shared/error-state";
import { MessageComposer } from "./message-composer";
import { useToast } from "@/hooks/use-toast";
import { formatDate, formatRelativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ConversationSummary } from "@/server/messaging/conversation.service";
import type { MessageView } from "@/server/messaging/message.service";
import type { StoryReplyAttachment } from "@/types/messaging.types";

export interface MessageThreadProps {
  conversationId: string;
  viewerId: string;
  onBack?: () => void;
}

interface ThreadResponse {
  conversation: ConversationSummary;
  messages: MessageView[];
  meta: { page: number; totalPages: number; total: number };
}

function findStoryReply(attachments: unknown): StoryReplyAttachment | null {
  if (!Array.isArray(attachments)) return null;
  for (const item of attachments) {
    if (
      item &&
      typeof item === "object" &&
      "type" in item &&
      (item as { type?: unknown }).type === "story_reply"
    ) {
      return item as StoryReplyAttachment;
    }
  }
  return null;
}

export function MessageThread({ conversationId, viewerId, onBack }: MessageThreadProps) {
  const t = useTranslations("messages");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();
  const bottomRef = useRef<HTMLDivElement>(null);

  const queryKey = useMemo(() => ["messages", conversationId], [conversationId]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey,
    queryFn: () =>
      api.get<ThreadResponse>(`/messages/${conversationId}`, { query: { page: 1, pageSize: 60 } }),
    refetchInterval: 5_000,
    refetchOnWindowFocus: true,
  });

  const sendMutation = useMutation({
    mutationFn: (body: string) => api.post(`/messages/${conversationId}`, { body }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: ["messages", "conversations"] });
    },
    onError: (error) => {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
      throw error;
    },
  });

  const muteMutation = useMutation({
    mutationFn: (muted: boolean) => api.patch(`/messages/${conversationId}`, { muted }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: ["messages", "conversations"] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (messageId: string) =>
      api.del(`/messages/${conversationId}`, { body: { messageId } } as never),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey }),
    onError: (error) => {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  const messages = data?.messages ?? [];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, conversationId]);

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  if (isError || !data) {
    return <ErrorState onRetry={() => void refetch()} />;
  }

  const other =
    data.conversation.other ??
    data.conversation.participants.find((p) => p.id !== viewerId) ??
    null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-3 border-b px-4 py-3">
        {onBack && (
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 lg:hidden"
            onClick={onBack}
            aria-label={tRoot("common.back")}
          >
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </Button>
        )}
        <Avatar
          src={other?.avatarUrl ?? null}
          name={other?.name ?? other?.username ?? "?"}
          size="sm"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">
            {other?.name ?? other?.username ?? t("unknownUser")}
          </p>
          {other?.username && (
            <Link
              href={`/authors/${other.username}`}
              className="text-xs text-muted-foreground hover:text-primary"
            >
              @{other.username}
            </Link>
          )}
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          aria-label={data.conversation.muted ? t("unmute") : t("mute")}
          onClick={() => muteMutation.mutate(!data.conversation.muted)}
          loading={muteMutation.isPending}
        >
          <BellOff
            className={cn("h-4 w-4", data.conversation.muted && "text-warning")}
            aria-hidden="true"
          />
        </Button>
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">{t("noMessages")}</p>
        ) : (
          messages.map((message, index) => {
            const previous = messages[index - 1];
            const showDate =
              !previous ||
              new Date(previous.createdAt).toDateString() !==
                new Date(message.createdAt).toDateString();
            const isMine = message.mine || message.sender.id === viewerId;

            return (
              <div key={message.id}>
                {showDate && (
                  <div className="my-4 flex items-center gap-3">
                    <span className="h-px flex-1 bg-border" />
                    <span className="text-[11px] text-muted-foreground">
                      {formatDate(message.createdAt, locale)}
                    </span>
                    <span className="h-px flex-1 bg-border" />
                  </div>
                )}
                <div
                  className={cn(
                    "group flex items-end gap-2",
                    isMine ? "justify-end" : "justify-start",
                  )}
                >
                  {!isMine && (
                    <Avatar
                      src={message.sender.avatarUrl}
                      name={message.sender.name ?? message.sender.username}
                      size="sm"
                      className="h-7 w-7"
                    />
                  )}
                  <div
                    className={cn(
                      "max-w-[78%] rounded-2xl px-3.5 py-2 text-sm leading-6",
                      isMine
                        ? "bg-primary text-primary-foreground"
                        : "bg-secondary text-secondary-foreground",
                    )}
                  >
                    {(() => {
                      const storyReply = findStoryReply(message.attachments);
                      if (!storyReply) return null;
                      return (
                        <div className="border-current/20 mb-2 flex items-center gap-2 rounded-lg border p-1.5">
                          <div className="h-12 w-9 shrink-0 overflow-hidden rounded">
                            {storyReply.storyMediaType === "VIDEO" ? (
                              <video
                                src={storyReply.storyMediaUrl}
                                className="h-full w-full object-cover"
                                muted
                                preload="metadata"
                              />
                            ) : (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={storyReply.storyMediaUrl}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-[10px] font-medium opacity-80">
                              {t("repliedToStory", { defaultValue: "Replied to story" })}
                            </p>
                            {storyReply.storyTextOverlay && (
                              <p className="truncate text-[10px] opacity-60">
                                {storyReply.storyTextOverlay}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                    <p className="whitespace-pre-wrap break-words">{message.body}</p>
                    <p
                      className={cn(
                        "mt-1 text-[10px]",
                        isMine ? "text-primary-foreground/70" : "text-muted-foreground",
                      )}
                    >
                      {formatRelativeTime(message.createdAt, locale)}
                    </p>
                  </div>
                  {isMine && (
                    <button
                      type="button"
                      onClick={() => deleteMutation.mutate(message.id)}
                      className="rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100"
                      aria-label={tRoot("common.delete")}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      <MessageComposer
        onSend={async (body) => {
          await sendMutation.mutateAsync(body);
        }}
        sending={sendMutation.isPending}
      />
    </div>
  );
}
