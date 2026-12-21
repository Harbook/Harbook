"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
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
  const [username, setUsername] = useState("");

  const startMutation = useMutation({
    mutationFn: () =>
      api.post<{ conversation: ConversationSummary }>("/messages", {
        username: username.trim(),
      }),
    onSuccess: (result) => {
      setUsername("");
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("newConversation")}</DialogTitle>
        </DialogHeader>
        <Input
          label={t("recipientUsername")}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="username"
          autoComplete="off"
          onKeyDown={(e) => {
            if (e.key === "Enter" && username.trim().length >= 3) {
              startMutation.mutate();
            }
          }}
        />
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={startMutation.isPending}
          >
            {tCommon("cancel")}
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
  );
}
