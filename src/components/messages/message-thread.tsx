"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { ArrowLeft, Bell, BellOff, ChevronDown, Phone, Video } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import { Avatar, Button, Spinner } from "@/components/ui";
import { ErrorState } from "@/components/shared/error-state";
import { MessageComposer } from "./message-composer";
import { MessageBubble } from "./message-bubble";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { formatDate, formatRelativeTime } from "@/lib/format";
import { usePresence } from "@/hooks/use-presence";
import type { ConversationSummary } from "@/server/messaging/conversation.service";
import type { MessageView } from "@/types/messaging.types";
import { useCall } from "@/hooks/use-call";
import { CallOverlay, type CallOverlayStatus } from "./call-overlay";

interface MessageThreadProps {
  conversationId: string;
}

interface ThreadResponse {
  conversation: ConversationSummary;
  messages: MessageView[];
  meta: { page: number; totalPages: number; total: number };
}

export function MessageThread({ conversationId }: MessageThreadProps) {
  const t = useTranslations("messages");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { user } = useAuth();

  const call = useCall(conversationId);
  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [showScrollButton, setShowScrollButton] = useState(false);
  const [replyTo, setReplyTo] = useState<MessageView | null>(null);

  const queryKey = useMemo(() => ["messages", "thread", conversationId], [conversationId]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey,
    queryFn: () =>
      api.get<ThreadResponse>(`/messages/${conversationId}`, {
        query: { page: 1, pageSize: 100 },
      }),
    refetchInterval: 5_000,
    refetchOnWindowFocus: true,
    enabled: Boolean(user),
  });

  // CHANGE (presence): live online/last-seen state for the other participant.
  // Called unconditionally (hooks rule) — disabled internally while the
  // thread query hasn't resolved the partner id yet.
  const presenceOtherId = data?.conversation.other?.id ?? null;
  const presence = usePresence(presenceOtherId ? [presenceOtherId] : []);

  const sendMutation = useMutation({
    mutationFn: ({
      body,
      attachments,
    }: {
      body: string;
      attachments?: Array<{ url: string; mediaType: "IMAGE" | "VIDEO"; name: string }>;
    }) => {
      const payload = {
        body,
        replyToId: replyTo?.id ?? null,
        ...(attachments && attachments.length > 0 && {
          attachments: attachments.map((a) => ({
            type: "media" as const,
            url: a.url,
            mediaType: a.mediaType,
          })),
        }),
      };
      return api.post(`/messages/${conversationId}`, payload);
    },
    onSuccess: () => {
      setReplyTo(null);
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: ["messages", "conversations"] });
      setTimeout(() => {
        bottomRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 100);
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
    mutationFn: (muted: boolean) =>
      api.patch(`/messages/${conversationId}`, { muted }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: ["messages", "conversations"] });
    },
  });

  const reactMutation = useMutation({
    mutationFn: ({
      messageId,
      emoji,
      has,
    }: {
      messageId: string;
      emoji: string;
      has: boolean;
    }) =>
      has
        ? api.del(`/messages/${conversationId}/${messageId}/react`)
        : api.post(`/messages/${conversationId}/${messageId}/react`, { emoji }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: (error) => {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (messageId: string) =>
      api.del(`/messages/${conversationId}`, { body: { messageId } } as never),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: ["messages", "conversations"] });
    },
    onError: (error) => {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  const editMutation = useMutation({
    mutationFn: ({ messageId, body }: { messageId: string; body: string }) =>
      api.patch(`/messages/${conversationId}/${messageId}`, { body }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: (error) => {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  const messages = useMemo(() => data?.messages ?? [], [data?.messages]);

  useEffect(() => {
    if (messages.length > 0) {
      bottomRef.current?.scrollIntoView({ block: "end" });
    }
  }, [messages.length, conversationId]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollButton(distance > 200);
  }, []);

  const scrollToBottom = () => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const startVoiceCall = () => {
    void call.startCall("VOICE").catch((err) => {
      toast.error(
        tRoot("errors.generic"),
        err instanceof ApiClientError ? err.message : undefined,
      );
    });
  };

  const startVideoCall = () => {
    void call.startCall("VIDEO").catch((err) => {
      toast.error(
        tRoot("errors.generic"),
        err instanceof ApiClientError ? err.message : undefined,
      );
    });
  };

  // CHANGE (calls): acceptCall re-throws on failure (e.g. the callee denies
  // microphone access, so getUserMedia rejects with a DOMException). Passing
  // it directly as `onAccept={call.acceptCall}` left that rejection
  // unhandled — an "Uncaught (in promise)" console error with no user
  // feedback. This wrapper surfaces the failure as a toast instead, with a
  // specific hint for the permission-denied / no-device cases.
  const handleAcceptCall = () => {
    void call.acceptCall().catch((err: unknown) => {
      const mediaDenied =
        err instanceof DOMException &&
        (err.name === "NotAllowedError" || err.name === "NotFoundError");
      toast.error(
        tRoot("errors.generic"),
        err instanceof ApiClientError
          ? err.message
          : mediaDenied
            ? t("mediaPermissionDenied", {
                defaultValue:
                  "Microphone/camera access was denied. Please allow it and try again.",
              })
            : undefined,
      );
    });
  };

  const grouped = useMemo(() => {
    return messages.map((message, index) => {
      const prev = messages[index - 1];
      const next = messages[index + 1];
      const sameDayWith = (a: MessageView, b: MessageView) =>
        new Date(a.createdAt).toDateString() === new Date(b.createdAt).toDateString();
      const within5Min = (a: MessageView, b: MessageView) =>
        Math.abs(new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()) <
        5 * 60 * 1000;

      const sameAsPrev =
        prev &&
        prev.sender.id === message.sender.id &&
        within5Min(prev, message) &&
        sameDayWith(prev, message);
      const sameAsNext =
        next &&
        next.sender.id === message.sender.id &&
        within5Min(message, next) &&
        sameDayWith(message, next);

      return {
        message,
        isFirstInGroup: !sameAsPrev,
        isLastInGroup: !sameAsNext,
        showDate: !prev || !sameDayWith(prev, message),
        dateLabel:
          !prev || !sameDayWith(prev, message)
            ? formatDate(message.createdAt, locale)
            : "",
      };
    });
  }, [messages, locale]);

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
    data.conversation.participants.find((p) => p.id !== user?.id) ??
    null;

  // CHANGE (calls): include `isStarting` so the call buttons disable the
  // instant the user clicks — BEFORE POST /calls resolves (~2s in prod).
  // Previously `call.call` was only set after the server responded, leaving
  // a window where a second click fired a duplicate POST that the server
  // rejected with 400 ("There is already an active call"). The hook-level
  // ref guard blocks the duplicate request; this adds the visual feedback.
  const callActive = Boolean(call.call) || call.isStarting;

  // CHANGE (read-receipts): own messages at or before this cursor are "seen".
  const otherLastReadAt = data.conversation.otherLastReadAt
    ? new Date(data.conversation.otherLastReadAt).getTime()
    : null;
  const otherOnline = other ? presence.isOnline(other.id) : false;
  const otherLastSeenAt = other ? presence.lastSeenAt(other.id) : null;

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <header className="flex shrink-0 items-center gap-2 border-b bg-card px-3 py-2 sm:px-4 sm:py-3">
        <Button
          variant="ghost"
          size="icon"
          className="h-9 w-9 shrink-0 lg:hidden"
          onClick={() => router.push("/messages")}
          aria-label={tRoot("common.back")}
        >
          <ArrowLeft className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
        </Button>

        {other && (
          <Link href={`/authors/${other.username}`} className="relative shrink-0">
            <Avatar
              src={other.avatarUrl}
              name={other.name ?? other.username}
              size="md"
              className="h-9 w-9 sm:h-10 sm:w-10"
            />
            {/* CHANGE (presence): online dot on the thread avatar. */}
            {otherOnline && (
              <span className="absolute bottom-0 end-0 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-card" />
            )}
          </Link>
        )}

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">
            {other?.name ?? other?.username ?? t("unknownUser")}
          </p>
          {/* CHANGE (presence): "Active now" / "Last seen …" replaces the bare
              @username line; username stays as the fallback before the first
              presence poll resolves. */}
          {otherOnline ? (
            <p className="truncate text-xs font-medium text-emerald-600">
              {t("activeNow", { defaultValue: "Active now" })}
            </p>
          ) : otherLastSeenAt ? (
            <p className="truncate text-xs text-muted-foreground">
              {t("lastSeen", {
                defaultValue: "Last seen {time}",
                time: formatRelativeTime(otherLastSeenAt, locale),
              })}
            </p>
          ) : (
            other?.username && (
              <Link
                href={`/authors/${other.username}`}
                className="truncate text-xs text-muted-foreground hover:text-primary"
              >
                @{other.username}
              </Link>
            )
          )}
        </div>

        {other && (
          <>
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 shrink-0"
              onClick={startVoiceCall}
              disabled={callActive}
              aria-label={t("voiceCall", { defaultValue: "Voice call" })}
            >
              <Phone className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 shrink-0"
              onClick={startVideoCall}
              disabled={callActive}
              aria-label={t("videoCall", { defaultValue: "Video call" })}
            >
              <Video className="h-4 w-4" aria-hidden="true" />
            </Button>
          </>
        )}

        <Button
          variant="ghost"
          size="icon"
          className="h-9 w-9 shrink-0"
          aria-label={data.conversation.muted ? t("unmute") : t("mute")}
          onClick={() => muteMutation.mutate(!data.conversation.muted)}
          loading={muteMutation.isPending}
        >
          {data.conversation.muted ? (
            <BellOff className="h-4 w-4 text-warning" aria-hidden="true" />
          ) : (
            <Bell className="h-4 w-4" aria-hidden="true" />
          )}
        </Button>
      </header>

      <div className="relative min-h-0 flex-1">
        {/* // CHANGE (messaging-ui): overflow-x-hidden kills the horizontal
        // scrollbar caused by the swipe-to-reply drag translating bubbles
        // (and the reply indicator at -start-8/-end-8) past the container. */}
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="absolute inset-0 overflow-y-auto overflow-x-hidden bg-gradient-to-b from-muted/20 to-background px-2 py-4 sm:px-4"
        >
          {messages.length === 0 ? (
            <div className="flex h-full items-center justify-center">
              <p className="text-sm text-muted-foreground">{t("noMessages")}</p>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-1">
              {grouped.map(({ message, isFirstInGroup, isLastInGroup, showDate, dateLabel }) => (
                <div key={message.id}>
                  {showDate && (
                    <div className="my-4 flex items-center gap-3">
                      <span className="h-px flex-1 bg-border" />
                      <span className="rounded-full bg-muted px-3 py-1 text-[11px] font-medium text-muted-foreground">
                        {dateLabel}
                      </span>
                      <span className="h-px flex-1 bg-border" />
                    </div>
                  )}
                  <MessageBubble
                    message={message}
                    viewerId={user?.id ?? ""}
                    seen={
                      message.sender.id === user?.id &&
                      otherLastReadAt !== null &&
                      new Date(message.createdAt).getTime() <= otherLastReadAt
                    }
                    isFirstInGroup={isFirstInGroup}
                    isLastInGroup={isLastInGroup}
                    onDelete={() => deleteMutation.mutate(message.id)}
                    onReply={() => setReplyTo(message)}
                    onEdit={(newBody) =>
                      editMutation.mutate({ messageId: message.id, body: newBody })
                    }
                    onReact={(emoji) => {
                      const existing = message.reactions.find((r) => r.emoji === emoji);
                      reactMutation.mutate({
                        messageId: message.id,
                        emoji,
                        has: existing?.mine ?? false,
                      });
                    }}
                  />
                </div>
              ))}
              <div ref={bottomRef} />
            </div>
          )}
        </div>

        {showScrollButton && (
          <button
            type="button"
            onClick={scrollToBottom}
            className="absolute bottom-4 left-1/2 z-10 flex h-10 w-10 -translate-x-1/2 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-110"
            aria-label={t("scrollToBottom", { defaultValue: "Scroll to bottom" })}
          >
            <ChevronDown className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
      </div>

      {replyTo && (
        <div className="flex shrink-0 items-center gap-2 border-t bg-muted/40 px-4 py-2">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-primary">
              {t("replyingTo", {
                name: replyTo.sender.name ?? replyTo.sender.username,
                defaultValue: "Replying to",
              })}
            </p>
            <p className="truncate text-xs text-muted-foreground">{replyTo.body}</p>
          </div>
          <button
            type="button"
            onClick={() => setReplyTo(null)}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            {tCommon("cancel")}
          </button>
        </div>
      )}

      <MessageComposer
        onSend={async (body, attachments) => {
          await sendMutation.mutateAsync({ body, attachments });
        }}
        sending={sendMutation.isPending}
      />

      {call.call && other && (
        <CallOverlay
          callType={call.call.callType}
          status={call.call.status as CallOverlayStatus}
          other={other}
          localStream={call.localStream}
          remoteStream={call.remoteStream}
          isMuted={call.isMuted}
          isVideoOff={call.isVideoOff}
          // CHANGE (calls): wrapped handler — see handleAcceptCall above.
          onAccept={handleAcceptCall}
          onReject={call.rejectCall}
          onEnd={call.endCall}
          onToggleMute={call.toggleMute}
          onToggleVideo={call.toggleVideo}
        />
      )}
    </div>
  );
}