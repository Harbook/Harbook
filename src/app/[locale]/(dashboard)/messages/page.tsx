"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { MessageSquare, Plus, Search } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
// import {
//   Button,
//   Card,
//   CardContent,
//   Dialog,
//   DialogContent,
//   DialogFooter,
//   DialogHeader,
//   DialogTitle,
//   Input,
// } from "@/components/ui";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ConversationList } from "@/components/messages/conversation-list";
import { MessageThread } from "@/components/messages/message-thread";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { useDebounce } from "@/hooks/use-debounce";
import { cn } from "@/lib/utils";
import type { ConversationSummary } from "@/server/messaging/conversation.service";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";


export default function MessagesPage() {
  const t = useTranslations("messages");
  const tRoot = useTranslations();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const [activeId, setActiveId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const [username, setUsername] = useState("");
  const debouncedSearch = useDebounce(search, 250);

  const { data, isLoading } = useQuery({
    queryKey: ["messages", "conversations"],
    queryFn: () => api.getPage<ConversationSummary>("/messages", { query: { page: 1, pageSize: 50 } }),
    refetchInterval: 15_000,
  });

  const startMutation = useMutation({
    mutationFn: () => api.post<{ conversation: ConversationSummary }>("/messages", { username: username.trim() }),
    onSuccess: (result) => {
      setActiveId(result.conversation.id);
      setNewOpen(false);
      setUsername("");
      void queryClient.invalidateQueries({ queryKey: ["messages", "conversations"] });
    },
    onError: (error) => {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  const conversations = (data?.items ?? []).filter((conversation) => {
    if (!debouncedSearch.trim()) return true;
    const term = debouncedSearch.toLowerCase();
    const other = conversation.other;
    return (
      other?.username.toLowerCase().includes(term) ||
      (other?.name ?? "").toLowerCase().includes(term)
    );
  });

  if (!user) return null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          <Button onClick={() => setNewOpen(true)}>
            <Plus className="me-2 h-4 w-4" aria-hidden="true" />
            {t("newConversation")}
          </Button>
        }
      />

      <Card className="overflow-hidden">
        <CardContent className="p-0">
          <div className="grid min-h-[560px] lg:grid-cols-[320px_minmax(0,1fr)]">
            <div
              className={cn(
                "min-h-0 border-e lg:block",
                activeId ? "hidden" : "block",
              )}
            >
              <div className="border-b p-3">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder={t("search")}
                    className="ps-9"
                    aria-label={t("search")}
                  />
                </div>
              </div>
              <div className="max-h-[520px] overflow-y-auto">
                <ConversationList
                  conversations={conversations}
                  activeId={activeId}
                  viewerId={user.id}
                  loading={isLoading}
                  onSelect={setActiveId}
                />
              </div>
            </div>

            <div className={cn("min-h-0", activeId ? "block" : "hidden lg:block")}>
              {activeId ? (
                <MessageThread
                  conversationId={activeId}
                  viewerId={user.id}
                  onBack={() => setActiveId(null)}
                />
              ) : (
                <EmptyState
                  icon={MessageSquare}
                  title={t("selectConversation")}
                  description={t("emptyDesc")}
                  className="h-full py-24"
                />
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("newConversation")}</DialogTitle>
          </DialogHeader>
          <Input
            label={t("recipientUsername")}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="username"
            autoComplete="off"
          />
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setNewOpen(false)}
              disabled={startMutation.isPending}
            >
              {tRoot("common.cancel")}
            </Button>
            <Button
              onClick={() => startMutation.mutate()}
              loading={startMutation.isPending}
              disabled={username.trim().length < 3}
            >
              {t("start")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}