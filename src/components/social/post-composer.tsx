"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { ImagePlus, Send, X } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MediaPicker } from "@/components/shared/media-picker";
import { useToast } from "@/hooks/use-toast";
// CHANGE (security/dom-xss): central URL sanitizer.
import { sanitizeImageUrl } from "@/lib/url";

export interface PostComposerProps {
  onPosted?(): void;
}

type Visibility = "PUBLIC" | "FOLLOWERS" | "PRIVATE";

/** CHANGE (social-home): max images attached to a single post. */
const MAX_MEDIA = 4;

export function PostComposer({ onPosted }: PostComposerProps) {
  const t = useTranslations("social");
  const tUploads = useTranslations("uploads");
  const tRoot = useTranslations();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [body, setBody] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("PUBLIC");
  // CHANGE (social-home): attached image URLs.
  const [media, setMedia] = useState<string[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);

  const mutation = useMutation({
    mutationFn: () =>
      api.post("/feed", { body: body.trim(), visibility, ...(media.length ? { media } : {}) }),
    onSuccess: () => {
      toast.success(t("postPublished"));
      setBody("");
      setMedia([]);
      setPickerOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["feed"] });
      void queryClient.invalidateQueries({ queryKey: ["posts"] });
      onPosted?.();
    },
    onError: (error) => {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  // NOTE: /feed's schema requires body.min(1), so text stays mandatory here.
  // See the media-only note in the review — enabling image-only posts needs a
  // one-line schema change on that route, not a UI change.
  const isValid = body.trim().length > 0;

  return (
    <div className="ink-card space-y-3 p-4">
      <Textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder={t("postPlaceholder")}
        aria-label={t("postPlaceholder")}
        rows={3}
        maxLength={2000}
      />

      {/* Attached images preview. */}
      {media.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {media.map((url, index) => {
            // CHANGE (security/dom-xss): only render safe URLs.
            const safeUrl = sanitizeImageUrl(url);
            return (
              <div key={`${url}-${index}`} className="relative overflow-hidden rounded-md border">
                {safeUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={safeUrl}
                    // CHANGE (seo): the author's own attachment preview is now
                    // announced by position instead of being an unlabelled image.
                    alt={t("attachedImageAlt", {
                      defaultValue: "Attached image {index}",
                      index: index + 1,
                    })}
                    className="h-24 w-full object-cover"
                  />
                ) : (
                  <div className="flex h-24 w-full items-center justify-center bg-muted text-[10px] text-muted-foreground">
                    Invalid image
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setMedia((prev) => prev.filter((_, i) => i !== index))}
                  aria-label={tUploads("remove")}
                  className="absolute end-1 top-1 rounded-full bg-black/60 p-1 text-white transition-colors hover:bg-black/80"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Reuses the shared MediaPicker (upload / library / URL). */}
      {pickerOpen && media.length < MAX_MEDIA && (
        <MediaPicker
          kind="IMAGE"
          label={tUploads("upload")}
          aspect="16 / 9"
          value={null}
          onChange={(url) => {
            if (!url) return;
            setMedia((prev) =>
              prev.includes(url) || prev.length >= MAX_MEDIA ? prev : [...prev, url],
            );
            setPickerOpen(false);
          }}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPickerOpen((value) => !value)}
            disabled={media.length >= MAX_MEDIA}
          >
            <ImagePlus className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
            {tUploads("upload")}
          </Button>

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
        </div>

        <div className="flex items-center gap-3">
          <span className="text-[11px] tabular-nums text-muted-foreground">{body.length}/2000</span>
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
    </div>
  );
}
