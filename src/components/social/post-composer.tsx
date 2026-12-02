"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Send } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { Button, Textarea } from "@/components/ui";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";

export interface PostComposerProps {
  onPosted?(): void;
}

type Visibility = "PUBLIC" | "FOLLOWERS" | "PRIVATE";

export function PostComposer({ onPosted }: PostComposerProps) {
  const t = useTranslations("social");
  const tRoot = useTranslations();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [body, setBody] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("PUBLIC");

  const mutation = useMutation({
    mutationFn: () => api.post("/feed", { body: body.trim(), visibility }),
    onSuccess: () => {
      toast.success(t("postPublished"));
      setBody("");
      void queryClient.invalidateQueries({ queryKey: ["feed"] });
      onPosted?.();
    },
    onError: (error) => {
      toast.error(tRoot("errors.generic"), error instanceof ApiClientError ? error.message : undefined);
    },
  });

  const isValid = body.trim().length > 0;

  return (
    <div className="ink-card space-y-3 p-4">
      <Textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder={t("postPlaceholder")}
        rows={3}
        maxLength={2000}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Select value={visibility} onValueChange={(v) => setVisibility(v as Visibility)}>
          <SelectTrigger className="w-auto min-w-[160px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="PUBLIC">{t("public")}</SelectItem>
            <SelectItem value="FOLLOWERS">{t("followersOnly")}</SelectItem>
            <SelectItem value="PRIVATE">{t("private")}</SelectItem>
          </SelectContent>
        </Select>

        <Button
          onClick={() => mutation.mutate()}
          loading={mutation.isPending}
          disabled={!isValid}
        >
          <Send className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
          {t("publishPost")}
        </Button>
      </div>
    </div>
  );
}