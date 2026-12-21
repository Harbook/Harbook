"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Globe, Users, Lock, Save, X } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

type Visibility = "PUBLIC" | "FOLLOWERS" | "PRIVATE";

const VIS_OPTIONS: Array<{ value: Visibility; icon: typeof Globe }> = [
  { value: "PUBLIC", icon: Globe },
  { value: "FOLLOWERS", icon: Users },
  { value: "PRIVATE", icon: Lock },
];

interface StoryEditDialogProps {
  storyId: string;
  initialText: string | null;
  initialVisibility: Visibility;
  onClose(): void;
  onSaved(): void;
}

export function StoryEditDialog({
  storyId,
  initialText,
  initialVisibility,
  onClose,
  onSaved,
}: StoryEditDialogProps) {
  const t = useTranslations("social");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [text, setText] = useState(initialText ?? "");
  const [visibility, setVisibility] = useState<Visibility>(initialVisibility);

  const save = useMutation({
    mutationFn: () =>
      api.patch(`/stories/${storyId}`, {
        textOverlay: text.trim() || null,
        visibility,
      }),
    onSuccess: () => {
      toast.success(t("storyUpdated", { defaultValue: "Story updated" }));
      void queryClient.invalidateQueries({ queryKey: ["stories"] });
      onSaved();
    },
    onError: (error) => {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  return (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm space-y-4 rounded-2xl bg-card p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold">
            {t("editStory", { defaultValue: "Edit Story" })}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-muted-foreground hover:bg-accent"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-medium text-muted-foreground">
            {t("text", { defaultValue: "Text" })}
          </label>
          <Input
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, 200))}
            placeholder={t("storyTextPlaceholder", { defaultValue: "Write something..." })}
            maxLength={200}
          />
        </div>

        <div className="space-y-2">
          <label className="text-xs font-medium text-muted-foreground">
            {t("storyVisibilityLabel", { defaultValue: "Who can see this?" })}
          </label>
          <div className="flex gap-1.5">
            {VIS_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = visibility === opt.value;
              const label =
                opt.value === "PUBLIC"
                  ? t("storyVisibilityPublic", { defaultValue: "Public" })
                  : opt.value === "FOLLOWERS"
                    ? t("storyVisibilityFollowers", { defaultValue: "Followers" })
                    : t("storyVisibilityPrivate", { defaultValue: "Private" });
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setVisibility(opt.value)}
                  aria-pressed={active}
                  className={cn(
                    "inline-flex flex-1 items-center justify-center gap-1 rounded-full border px-2 py-1.5 text-xs transition-colors",
                    active
                      ? "border-primary bg-primary/10 text-primary"
                      : "text-muted-foreground hover:border-primary/40",
                  )}
                >
                  <Icon className="h-3 w-3" aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t pt-3">
          <Button variant="ghost" onClick={onClose} disabled={save.isPending}>
            {tCommon("cancel")}
          </Button>
          <Button onClick={() => save.mutate()} loading={save.isPending}>
            <Save className="me-1.5 h-4 w-4" aria-hidden="true" />
            {tCommon("save")}
          </Button>
        </div>
      </div>
    </div>
  );
}