"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { ChevronLeft, Send } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
// import { Avatar, Button, Card, CardContent, Input, Skeleton } from "@/components/ui";
import { ErrorState } from "@/components/shared/error-state";
import { ConversationView } from "@/components/messages/conversation-view";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar } from "@/components/ui/avatar";


interface ConversationMeta {
  id: string;
  other: {
    id: string;
    username: string;
    name: string | null;
    avatarUrl: string | null;
  } | null;
}

export default function ConversationDetailPage() {
  const { conversationId } = useParams<{ conversationId: string }>();
  const t = useTranslations("messages");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const { user } = useAuth();

  const [body, setBody] = useState("");

  const { data: meta, isLoading, isError, refetch } = useQuery({
    queryKey: ["messages", "conversation-meta", conversationId],
    queryFn: () =>
      api
        .getPage<{ id: string; other: ConversationMeta["other"]; lastMessage: unknown; unreadCount: number }>(
          "/messages/conversations",
          { query: { page: 1, pageSize: 100 } },
        )
        .then((result) => result.items.find((item) => item.id === conversationId) as ConversationMeta | undefined),
  });

  const send = useMutation({
    mutationFn: () =>
      api.post(`/messages/${conversationId}`, { body: body.trim() }),
    onSuccess: () => {
      setBody("");
    },
    onError: (error) =>
      toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined),
  });

  useEffect(() => {
    if (conversationId && user) {
      api.post(`/messages/${conversationId}/read`, {}).catch(() => undefined);
    }
  }, [conversationId, user]);

  if (!user) return null;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link
        href="/messages"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t("backToList")}
      </Link>

      <Card className="ink-card overflow-hidden">
        <div className="flex items-center gap-3 border-b p-4">
          {isLoading ? (
            <Skeleton className="h-10 w-10 rounded-full" />
          ) : meta?.other ? (
            <Avatar
              src={meta.other.avatarUrl}
              name={meta.other.name ?? meta.other.username}
              size="md"
            />
          ) : null}
          <div className="min-w-0 flex-1">
            {isLoading ? (
              <Skeleton className="h-5 w-40" />
            ) : meta?.other ? (
              <>
                <p className="truncate font-semibold">
                  {meta.other.name ?? meta.other.username}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  @{meta.other.username}
                </p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{t("unknownUser")}</p>
            )}
          </div>
        </div>

        <div className="h-[60vh] min-h-[400px] overflow-y-auto">
          {isLoading ? (
            <div className="flex h-full items-center justify-center">
              <Skeleton className="h-24 w-3/4" />
            </div>
          ) : isError ? (
            <div className="p-4">
              <ErrorState onRetry={() => void refetch()} />
            </div>
          ) : (
            <ConversationView conversationId={conversationId} currentUserId={user.id} />
          )}
        </div>

        <div className="border-t p-3">
          <div className="flex items-end gap-2">
            <Input
              value={body}
              onChange={(event) => setBody(event.target.value)}
              placeholder={t("composePlaceholder")}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && body.trim()) {
                  event.preventDefault();
                  send.mutate();
                }
              }}
              className="flex-1"
            />
            <Button
              onClick={() => send.mutate()}
              loading={send.isPending}
              disabled={!body.trim()}
              className="gap-1.5"
            >
              <Send className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
              {t("send")}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}