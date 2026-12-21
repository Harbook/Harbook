"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { Search, UserPlus } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { useDebounce } from "@/hooks/use-debounce";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import type { ConversationSummary } from "@/server/messaging/conversation.service";

interface UserHit {
  id: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
}

interface NewConversationDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
}

export function NewConversationDialog({ open, onOpenChange }: NewConversationDialogProps) {
  const t = useTranslations("messages");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const toast = useToast();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<UserHit | null>(null);
  const debounced = useDebounce(search, 250);
  const term = debounced.trim();

  useEffect(() => {
    if (!open) {
      setSearch("");
      setSelected(null);
    }
  }, [open]);

  const searchQuery = useQuery({
    queryKey: ["users", "search", term],
    queryFn: () =>
      api
        .get<{ users: UserHit[] }>("/users/search", { query: { q: term } })
        .then((d) => d.users),
    enabled: open && term.length > 0,
    staleTime: 10_000,
  });

  const startMutation = useMutation({
    mutationFn: (username: string) =>
      api.post<{ conversation: ConversationSummary }>("/messages", { username }),
    onSuccess: (result) => {
      onOpenChange(false);
      void queryClient.invalidateQueries({ queryKey: ["messages", "conversations"] });
      router.push(`/messages/${result.conversation.id}`);
    },
    onError: (error) => {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  const users = searchQuery.data ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("newConversation")}</DialogTitle>
        </DialogHeader>

        {selected ? (
          <div className="flex items-center gap-3 rounded-lg border bg-primary/5 p-3">
            <Avatar
              src={selected.avatarUrl}
              name={selected.name ?? selected.username}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">
                {selected.name ?? selected.username}
              </p>
              <p className="truncate text-xs text-muted-foreground">@{selected.username}</p>
            </div>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              {tCommon("cancel")}
            </button>
          </div>
        ) : (
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("searchPeople")}
                className="ps-9"
                autoFocus
                autoComplete="off"
              />
            </div>

            {term.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {t("searchPeopleHint")}
              </p>
            ) : searchQuery.isLoading ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {tCommon("loading")}
              </p>
            ) : users.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {t("noUsersFound")}
              </p>
            ) : (
              <div className="max-h-72 overflow-y-auto">
                <ul className="space-y-1">
                  {users.map((u) => (
                    <li key={u.id}>
                      <button
                        type="button"
                        onClick={() => setSelected(u)}
                        className="flex w-full items-center gap-3 rounded-lg p-2 text-start transition-colors hover:bg-accent"
                      >
                        <Avatar
                          src={u.avatarUrl}
                          name={u.name ?? u.username}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">
                            {u.name ?? u.username}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            @{u.username}
                          </p>
                        </div>
                        <UserPlus
                          className="h-4 w-4 text-muted-foreground"
                          aria-hidden="true"
                        />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {tCommon("cancel")}
          </Button>
          <Button
            onClick={() => selected && startMutation.mutate(selected.username)}
            loading={startMutation.isPending}
            disabled={!selected}
          >
            {t("start")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}