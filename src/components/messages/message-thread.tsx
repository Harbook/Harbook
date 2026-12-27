"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowLeft,
  Bell,
  BellOff,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  Phone,
  Settings2,
  Video,
} from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import { Avatar, Button, Spinner } from "@/components/ui";
import { ErrorState } from "@/components/shared/error-state";
import { MessageComposer } from "./message-composer";
import { MessageBubble } from "./message-bubble";
import { CallBubble } from "./call-bubble";
import { ConversationInfoPanel } from "./conversation-info-panel";
import { SoundToggle } from "./sound-toggle";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { formatDate, formatRelativeTime } from "@/lib/format";
import { usePresence } from "@/hooks/use-presence";
import { useConversationSettings } from "@/hooks/use-conversation-settings";
import { useMessengerUI, useSidebarCollapsed } from "@/hooks/use-messenger-ui";
import { useConversationChannel } from "@/hooks/use-messenger-sync";
import { sound } from "@/lib/sound-engine";
import type { ConversationSummary } from "@/server/messaging/conversation.service";
import type { CallSummary } from "@/server/calls/call.service";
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

// CHANGE (call-timeline): only terminal calls render inline; live ones own
// the overlay.
const TERMINAL_CALL_STATUSES = new Set(["ENDED", "MISSED", "REJECTED", "CANCELLED", "FAILED"]);

type TimelineItem =
  | { kind: "message"; at: string; message: MessageView }
  | { kind: "call"; at: string; call: CallSummary };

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
  const settings = useConversationSettings(conversationId);
  const collapsed = useSidebarCollapsed();
  const toggleSidebar = useMessengerUI((s) => s.toggleSidebar);

  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [showScrollButton, setShowScrollButton] = useState(false);
  const [replyTo, setReplyTo] = useState<MessageView | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);

  const queryKey = useMemo(() => ["messages", "thread", conversationId], [conversationId]);
  const historyKey = useMemo(() => ["calls", "history", conversationId], [conversationId]);

  /**
   * CHANGE (db-load): no more 5-second polling. Pusher invalidates this query
   * the instant a message lands, and the shell's 30s fingerprint probe is the
   * safety net. Window focus still catches up immediately, so the thread is
   * never stale — it is actually FRESHER than the old polling loop.
   */
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey,
    queryFn: () =>
      api.get<ThreadResponse>(`/messages/${conversationId}`, {
        query: { page: 1, pageSize: 100 },
      }),
    refetchOnWindowFocus: true,
    enabled: Boolean(user),
  });

  /**
   * CHANGE (db-load): call history no longer polls every 5s. It refreshes when
   * a live call ends (effect below) and when the tab regains focus.
   */
  const { data: historyData } = useQuery({
    queryKey: historyKey,
    queryFn: () =>
      api.get<{ calls: CallSummary[] }>("/calls", { query: { conversationId } }),
    enabled: Boolean(user),
    refetchOnWindowFocus: true,
  });

  // Refresh history whenever a live call ends (id → undefined).
  const liveCallId = call.call?.id;
  useEffect(() => {
    if (!liveCallId) {
      void queryClient.invalidateQueries({ queryKey: historyKey });
    }
  }, [liveCallId, queryClient, historyKey]);

  /**
   * CHANGE (db-load): realtime invalidation. Own sends are skipped because the
   * send mutation already invalidates — no duplicate round-trip.
   */
  useConversationChannel(conversationId, {
    onMessage: (event) => {
      if (event.senderId === user?.id) return;
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: ["messages", "conversations"] });
    },
    onUpdated: () => {
      void queryClient.invalidateQueries({ queryKey });
    },
    onRead: (event) => {
      if (event.by === user?.id) return;
      void queryClient.invalidateQueries({ queryKey });
    },
  });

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
      // CHANGE (messaging-sounds): synthesized send pop (per-conversation toggle).
      if (settings.soundsEnabled) sound.playSent();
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
    mutationFn: (muted: boolean) => api.patch(`/messages/${conversationId}`, { muted }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: ["messages", "conversations"] });
    },
  });

  const reactMutation = useMutation({
    mutationFn: ({ messageId, emoji, has }: { messageId: string; emoji: string; has: boolean }) =>
      has
        ? api.del(`/messages/${conversationId}/${messageId}/react`)
        : api.post(`/messages/${conversationId}/${messageId}/react`, { emoji }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: (error) => {
      toast.error(tRoot("errors.generic"), error instanceof ApiClientError ? error.message : undefined);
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
      toast.error(tRoot("errors.generic"), error instanceof ApiClientError ? error.message : undefined);
    },
  });

  const editMutation = useMutation({
    mutationFn: ({ messageId, body }: { messageId: string; body: string }) =>
      api.patch(`/messages/${conversationId}/${messageId}`, { body }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: (error) => {
      toast.error(tRoot("errors.generic"), error instanceof ApiClientError ? error.message : undefined);
    },
  });

  const messages = useMemo(() => data?.messages ?? [], [data?.messages]);

  // CHANGE (messaging-sounds): receive pop for genuinely NEW incoming messages.
  // Still diffed by id — now it fires the moment Pusher delivers, not on a poll.
  const prevIdsRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    prevIdsRef.current = null;
  }, [conversationId]);
  useEffect(() => {
    const ids = new Set(messages.map((m) => m.id));
    if (prevIdsRef.current) {
      const hasFreshIncoming = messages.some(
        (m) => !prevIdsRef.current!.has(m.id) && m.sender.id !== user?.id,
      );
      if (hasFreshIncoming && settings.soundsEnabled) sound.playReceived();
    }
    prevIdsRef.current = ids;
  }, [messages, user?.id, settings.soundsEnabled]);

  useEffect(() => {
    if (messages.length > 0) bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, conversationId]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollButton(distance > 200);
  }, []);

  const scrollToBottom = () => bottomRef.current?.scrollIntoView({ behavior: "smooth" });

  const startVoiceCall = () => {
    void call.startCall("VOICE").catch((err) => {
      toast.error(tRoot("errors.generic"), err instanceof ApiClientError ? err.message : undefined);
    });
  };
  const startVideoCall = () => {
    void call.startCall("VIDEO").catch((err) => {
      toast.error(tRoot("errors.generic"), err instanceof ApiClientError ? err.message : undefined);
    });
  };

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
                defaultValue: "Microphone/camera access was denied. Please allow it and try again.",
              })
            : undefined,
      );
    });
  };

  // CHANGE (call-timeline): merge messages + terminal calls chronologically.
  const timeline = useMemo<TimelineItem[]>(() => {
    const items: TimelineItem[] = messages.map((m) => ({
      kind: "message",
      at: m.createdAt,
      message: m,
    }));
    for (const c of historyData?.calls ?? []) {
      if (TERMINAL_CALL_STATUSES.has(c.status)) {
        items.push({ kind: "call", at: c.endedAt ?? c.startedAt, call: c });
      }
    }
    return items.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
  }, [messages, historyData]);

  const grouped = useMemo(() => {
    const sameDay = (a: string, b: string) =>
      new Date(a).toDateString() === new Date(b).toDateString();
    const within5Min = (a: string, b: string) =>
      Math.abs(new Date(b).getTime() - new Date(a).getTime()) < 5 * 60 * 1000;

    return timeline.map((item, index) => {
      const prev = timeline[index - 1];
      const next = timeline[index + 1];
      let isFirstInGroup = true;
      let isLastInGroup = true;
      if (item.kind === "message") {
        if (prev?.kind === "message") {
          isFirstInGroup = !(
            prev.message.sender.id === item.message.sender.id &&
            within5Min(prev.at, item.at) &&
            sameDay(prev.at, item.at)
          );
        }
        if (next?.kind === "message") {
          isLastInGroup = !(
            next.message.sender.id === item.message.sender.id &&
            within5Min(item.at, next.at) &&
            sameDay(item.at, next.at)
          );
        }
      }
      return {
        item,
        isFirstInGroup,
        isLastInGroup,
        showDate: !prev || !sameDay(prev.at, item.at),
        dateLabel: !prev || !sameDay(prev.at, item.at) ? formatDate(item.at, locale) : "",
      };
    });
  }, [timeline, locale]);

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

  const otherLastReadAt = data.conversation.otherLastReadAt
    ? new Date(data.conversation.otherLastReadAt).getTime()
    : null;
  const otherOnline = other ? presence.isOnline(other.id) : false;
  const otherLastSeenAt = other ? presence.lastSeenAt(other.id) : null;
  const callActive = Boolean(call.call) || call.isStarting;

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <header className="flex shrink-0 items-center gap-1.5 border-b bg-card px-3 py-2 sm:gap-2 sm:px-4 sm:py-3">
        <Button
          variant="ghost"
          size="icon"
          className="h-9 w-9 shrink-0 lg:hidden"
          onClick={() => router.push("/messages")}
          aria-label={tRoot("common.back")}
        >
          <ArrowLeft className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
        </Button>

        {/* CHANGE (messaging-ui): re-open the collapsed sidebar from the thread. */}
        <Button
          variant="ghost"
          size="icon"
          className="hidden h-9 w-9 shrink-0 lg:inline-flex"
          onClick={toggleSidebar}
          aria-label={
            collapsed
              ? t("expandSidebar", { defaultValue: "Expand sidebar" })
              : t("collapseSidebar", { defaultValue: "Collapse sidebar" })
          }
        >
          {collapsed ? (
            <PanelLeftOpen className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          ) : (
            <PanelLeftClose className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          )}
        </Button>

        {/* CHANGE (conversation-info): avatar/name open the info panel —
            profile navigation moved inside it. */}
        {other ? (
          <button
            type="button"
            onClick={() => setInfoOpen(true)}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-0.5 text-start transition-colors hover:bg-accent/60"
            aria-label={t("conversationInfo", { defaultValue: "Conversation info" })}
          >
            <span className="relative shrink-0">
              <Avatar
                src={other.avatarUrl}
                name={other.name ?? other.username}
                size="md"
                className="h-9 w-9 sm:h-10 sm:w-10"
              />
              {otherOnline && (
                <span className="absolute bottom-0 end-0 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-card" />
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">
                {other.name ?? other.username}
              </span>
              {otherOnline ? (
                <span className="block truncate text-xs font-medium text-emerald-600">
                  {t("activeNow", { defaultValue: "Active now" })}
                </span>
              ) : otherLastSeenAt ? (
                <span className="block truncate text-xs text-muted-foreground">
                  {t("lastSeen", {
                    defaultValue: "Last seen {time}",
                    time: formatRelativeTime(otherLastSeenAt, locale),
                  })}
                </span>
              ) : (
                <span className="block truncate text-xs text-muted-foreground">
                  @{other.username}
                </span>
              )}
            </span>
          </button>
        ) : (
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{t("unknownUser")}</p>
          </div>
        )}

        {other && (
          <>
            <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" onClick={startVoiceCall}
              disabled={callActive} aria-label={t("voiceCall", { defaultValue: "Voice call" })}>
              <Phone className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" onClick={startVideoCall}
              disabled={callActive} aria-label={t("videoCall", { defaultValue: "Video call" })}>
              <Video className="h-4 w-4" aria-hidden="true" />
            </Button>
          </>
        )}

        <SoundToggle />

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

        <Button
          variant="ghost"
          size="icon"
          className="hidden h-9 w-9 shrink-0 sm:inline-flex"
          onClick={() => setInfoOpen(true)}
          aria-label={t("conversationSettings", { defaultValue: "Conversation settings" })}
        >
          <Settings2 className="h-4 w-4" aria-hidden="true" />
        </Button>
      </header>

      <div className="relative min-h-0 flex-1">
        {/* CHANGE (conversation-info): wallpaper applies live; overflow-x-hidden
            kills the swipe-drag horizontal scrollbar; hb-scroll styles it. */}
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className={`hb-scroll absolute inset-0 overflow-y-auto overflow-x-hidden px-2 py-4 sm:px-4 ${settings.wallpaper.className}`}
        >
          {timeline.length === 0 ? (
            <div className="flex h-full items-center justify-center">
              <p className="text-sm text-muted-foreground">{t("noMessages")}</p>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-1">
              {grouped.map(({ item, isFirstInGroup, isLastInGroup, showDate, dateLabel }) => (
                <div key={item.kind === "message" ? item.message.id : `call-${item.call.id}`}>
                  {showDate && (
                    <div className="my-4 flex items-center gap-3">
                      <span className="h-px flex-1 bg-border" />
                      <span className="rounded-full bg-muted px-3 py-1 text-[11px] font-medium text-muted-foreground">
                        {dateLabel}
                      </span>
                      <span className="h-px flex-1 bg-border" />
                    </div>
                  )}
                  {item.kind === "message" ? (
                    <MessageBubble
                      message={item.message}
                      viewerId={user?.id ?? ""}
                      isFirstInGroup={isFirstInGroup}
                      isLastInGroup={isLastInGroup}
                      seen={
                        item.message.sender.id === user?.id &&
                        otherLastReadAt !== null &&
                        new Date(item.message.createdAt).getTime() <= otherLastReadAt
                      }
                      onDelete={() => deleteMutation.mutate(item.message.id)}
                      onReply={() => setReplyTo(item.message)}
                      onEdit={(newBody) =>
                        editMutation.mutate({ messageId: item.message.id, body: newBody })
                      }
                      onReact={(emoji) => {
                        const existing = item.message.reactions.find((r) => r.emoji === emoji);
                        reactMutation.mutate({
                          messageId: item.message.id,
                          emoji,
                          has: existing?.mine ?? false,
                        });
                      }}
                    />
                  ) : (
                    <CallBubble
                      call={item.call}
                      viewerId={user?.id ?? ""}
                      disabled={callActive}
                      onRedial={(type) => (type === "VIDEO" ? startVideoCall() : startVoiceCall())}
                    />
                  )}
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
          <button type="button" onClick={() => setReplyTo(null)} className="text-xs text-muted-foreground hover:text-foreground">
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

      {other && (
        <ConversationInfoPanel
          open={infoOpen}
          onClose={() => setInfoOpen(false)}
          conversationId={conversationId}
          other={other}
          messages={messages}
          online={otherOnline}
          lastSeenAt={otherLastSeenAt}
          muted={data.conversation.muted}
          onToggleMute={(v) => muteMutation.mutate(v)}
          onVoiceCall={() => {
            setInfoOpen(false);
            startVoiceCall();
          }}
          onVideoCall={() => {
            setInfoOpen(false);
            startVideoCall();
          }}
          callDisabled={callActive}
        />
      )}

      {call.call && other && (
        <CallOverlay
          callType={call.call.callType}
          status={call.call.status as CallOverlayStatus}
          other={other}
          localStream={call.localStream}
          remoteStream={call.remoteStream}
          isMuted={call.isMuted}
          isVideoOff={call.isVideoOff}
          micGain={call.micGain}
          onMicGainChange={call.setMicGain}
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