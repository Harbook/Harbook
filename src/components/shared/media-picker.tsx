"use client";

import { useCallback, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Check, ImagePlus, Loader2, Trash2, Upload, X } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { useUpload, type UploadedAsset } from "@/hooks/use-upload";
import { useToast } from "@/hooks/use-toast";
import { formatBytes } from "@/lib/format";
import { cn } from "@/lib/utils";
// CHANGE (security/dom-xss): central URL sanitizer for every rendered <img>.
import { sanitizeImageUrl } from "@/lib/url";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Badge } from "../ui/badge";
import { Spinner } from "../ui/spinner";

export interface MediaPickerProps {
  value: string | null;
  onChange(url: string | null): void;
  kind?: "IMAGE" | "COVER" | "AVATAR";
  label: string;
  hint?: string;
  /** Aspect ratio of the preview frame, e.g. "2 / 3" for book covers. */
  aspect?: string;
  className?: string;
}

export function MediaPicker({
  value,
  onChange,
  kind = "IMAGE",
  label,
  hint,
  aspect = "16 / 9",
  className,
}: MediaPickerProps) {
  const t = useTranslations("uploads");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);

  const { upload, progress, uploading, error, reset } = useUpload();
  const [dragging, setDragging] = useState(false);
  const [tab, setTab] = useState<"upload" | "library">("upload");
  const [urlDraft, setUrlDraft] = useState("");

  const assets = useQuery({
    queryKey: ["uploads", kind],
    queryFn: () => api.getPage<UploadedAsset>("/uploads", { query: { kind, pageSize: 24 } }),
    enabled: tab === "library",
  });

  const items = assets.data?.items ?? [];

  const removeAsset = useMutation({
    mutationFn: (id: string) => api.del("/uploads", { body: { id } }),
    onSuccess: () => {
      toast.success(t("deleted"));
      void queryClient.invalidateQueries({ queryKey: ["uploads"] });
    },
    onError: (err) =>
      toast.error(tErrors("generic"), err instanceof ApiClientError ? err.message : undefined),
  });

  const handleFile = useCallback(
    async (file: File) => {
      try {
        const result = await upload(file, kind);
        onChange(result.asset.url);
        toast.success(t("uploaded"));
        void queryClient.invalidateQueries({ queryKey: ["uploads"] });
        reset();
      } catch (err) {
        toast.error(t("failed"), err instanceof ApiClientError ? err.message : undefined);
      }
    },
    [upload, kind, onChange, toast, t, queryClient, reset],
  );

  const onDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  const applyUrl = () => {
    const trimmed = urlDraft.trim();
    // CHANGE (security/dom-xss): reject dangerous schemes before applying.
    if (!sanitizeImageUrl(trimmed)) {
      toast.error(t("invalidUrl"));
      return;
    }
    onChange(trimmed);
    setUrlDraft("");
    toast.success(t("applied"));
  };

  // CHANGE (security/dom-xss): sanitize the preview URL once per render.
  const safeValue = sanitizeImageUrl(value);

  return (
    <div className={cn("space-y-3", className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium">{label}</span>
        <div className="flex rounded-full border bg-card p-0.5">
          {(["upload", "library"] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={cn(
                "rounded-full px-3 py-1 text-[11px] font-semibold transition-colors",
                tab === key ? "bg-primary text-primary-foreground" : "text-muted-foreground",
              )}
            >
              {key === "upload" ? t("upload") : t("library")}
            </button>
          ))}
        </div>
      </div>

      <div
        className="relative overflow-hidden rounded-xl border bg-secondary"
        style={{ aspectRatio: aspect }}
      >
        {safeValue ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={safeValue} alt="" className="h-full w-full object-cover" />
            <div className="absolute inset-x-0 bottom-0 flex justify-end gap-1.5 bg-gradient-to-t from-[hsl(var(--scrim)/0.7)] to-transparent p-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => inputRef.current?.click()}
                disabled={uploading}
              >
                <Upload className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                {t("replace")}
              </Button>
              <Button size="sm" variant="destructive" onClick={() => onChange(null)}>
                <X className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                {t("remove")}
              </Button>
            </div>
          </>
        ) : (
          <div className="aurora flex h-full w-full flex-col items-center justify-center gap-2 text-center">
            <ImagePlus className="ink-text h-7 w-7" aria-hidden="true" />
            <p className="px-4 text-xs text-muted-foreground">{hint ?? t("dropHint")}</p>
          </div>
        )}

        {uploading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[hsl(var(--scrim)/0.72)] backdrop-blur-sm">
            <Loader2 className="h-7 w-7 animate-spin text-white" aria-hidden="true" />
            <div className="h-1.5 w-40 overflow-hidden rounded-full bg-white/25">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[hsl(var(--amber))] to-[hsl(var(--teal))] transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
            <span className="text-xs font-semibold tabular-nums text-white">{progress}%</span>
          </div>
        )}
      </div>

      {tab === "upload" ? (
        <div className="space-y-2">
          <div
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cn(
              "flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border-2 border-dashed p-4 text-center transition-colors",
              dragging ? "border-[hsl(var(--ink))] bg-[hsl(var(--ink)/0.06)]" : "hover:bg-accent",
            )}
            onClick={() => inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") inputRef.current?.click();
            }}
          >
            <Upload className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <span className="text-xs font-medium">{t("dropOrBrowse")}</span>
            <span className="text-[11px] text-muted-foreground">{t("imageLimits")}</span>
          </div>

          <div className="flex gap-2">
            <Input
              value={urlDraft}
              onChange={(event) => setUrlDraft(event.target.value)}
              placeholder="https://…"
              aria-label={t("pasteUrl")}
              className="h-9 text-xs"
            />
            <Button size="sm" variant="outline" onClick={applyUrl} disabled={!urlDraft.trim()}>
              {t("useUrl")}
            </Button>
          </div>

          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>
      ) : (
        <div className="space-y-2">
          {assets.isLoading ? (
            <div className="flex justify-center py-6">
              <Spinner />
            </div>
          ) : items.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">{t("emptyLibrary")}</p>
          ) : (
            <div className="grid max-h-56 grid-cols-3 gap-2 overflow-y-auto pe-1">
              {items.map((asset) => {
                const selected = asset.url === value;
                // CHANGE (security/dom-xss): sanitize the thumbnail URL.
                const safeThumb = sanitizeImageUrl(asset.url);
                return (
                  <div key={asset.id} className="group relative">
                    <button
                      type="button"
                      onClick={() => {
                        onChange(asset.url);
                        toast.success(t("applied"));
                      }}
                      className={cn(
                        "block w-full overflow-hidden rounded-lg border transition-all",
                        selected
                          ? "border-[hsl(var(--teal))] ring-2 ring-[hsl(var(--teal)/0.4)]"
                          : "hover:border-primary",
                      )}
                      style={{ aspectRatio: aspect }}
                    >
                      {safeThumb ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={safeThumb} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-muted text-[10px] text-muted-foreground">
                          Invalid
                        </div>
                      )}
                      {selected && (
                        <span className="absolute end-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-[hsl(var(--teal))]">
                          <Check className="h-3 w-3 text-white" aria-hidden="true" />
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (asset.url === value) onChange(null);
                        removeAsset.mutate(asset.id);
                      }}
                      className="absolute start-1 top-1 hidden h-5 w-5 items-center justify-center rounded-full bg-destructive text-destructive-foreground group-hover:flex"
                      aria-label={t("delete")}
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <span className="mt-0.5 block truncate text-[10px] tabular-nums text-muted-foreground">
                      {formatBytes(asset.sizeBytes)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void handleFile(file);
          event.target.value = "";
        }}
      />

      {value && (
        <Badge variant="secondary" className="text-[10px]">
          {t("selected")}
        </Badge>
      )}
    </div>
  );
}
