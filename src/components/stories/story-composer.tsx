"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import {
  X,
  ImagePlus,
  Type,
  Palette,
  Sparkles,
  Globe,
  Users,
  Lock,
  Shield,
  RotateCw,
  Move,
} from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MediaPicker } from "@/components/shared/media-picker";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { sanitizeImageUrl } from "@/lib/url";

interface StoryComposerProps {
  onClose(): void;
  onCreated(): void;
}

/** Predefined gradient backgrounds for text-only stories. */
const BG_PRESETS = [
  { name: "Purple Dream", value: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)" },
  { name: "Pink Sunset", value: "linear-gradient(135deg, #f093fb 0%, #f5576c 100%)" },
  { name: "Ocean Blue", value: "linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)" },
  { name: "Fresh Mint", value: "linear-gradient(135deg, #43e97b 0%, #38f9d7 100%)" },
  { name: "Warm Glow", value: "linear-gradient(135deg, #fa709a 0%, #fee140 100%)" },
  { name: "Lavender", value: "linear-gradient(135deg, #a18cd1 0%, #fbc2eb 100%)" },
  { name: "Midnight", value: "#0f172a" },
  { name: "Pure White", value: "#ffffff" },
  { name: "Deep Red", value: "linear-gradient(135deg, #eb3349 0%, #f45c43 100%)" },
  { name: "Royal Gold", value: "linear-gradient(135deg, #f7971e 0%, #ffd200 100%)" },
  { name: "Forest", value: "linear-gradient(135deg, #134e5e 0%, #71b280 100%)" },
  { name: "Cosmic", value: "linear-gradient(135deg, #2c3e50 0%, #4ca1af 100%)" },
];

/** Text style presets for overlay text. */
const TEXT_STYLES = [
  { name: "Classic", className: "font-sans font-bold" },
  { name: "Serif", className: "font-serif italic" },
  { name: "Mono", className: "font-mono" },
  { name: "Bold", className: "font-sans font-black uppercase tracking-wider" },
];

type StoryVisibility = "PUBLIC" | "FOLLOWERS" | "PRIVATE";

const VISIBILITY_OPTIONS: Array<{ value: StoryVisibility; icon: typeof Globe }> = [
  { value: "PUBLIC", icon: Globe },
  { value: "FOLLOWERS", icon: Users },
  { value: "PRIVATE", icon: Lock },
];

const MAX_TEXT_LENGTH = 200;

/** Minimum/maximum text scale (client + server share these bounds). */
const MIN_SCALE = 0.25;
const MAX_SCALE = 8;

export function StoryComposer({ onClose, onCreated }: StoryComposerProps) {
  const t = useTranslations("social");
  const tRoot = useTranslations();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [textOverlay, setTextOverlay] = useState("");
  const [bgPreset, setBgPreset] = useState(BG_PRESETS[0]!);
  const [textStyleIndex, setTextStyleIndex] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"media" | "text" | "bg">("media");
  const [visibility, setVisibility] = useState<StoryVisibility>("FOLLOWERS");

  // Free-form text transform. Positions are percentages of the preview box.
  // No clamping is applied here: the user can move the text anywhere,
  // including partially off-screen. Only scale is bounded for safety.
  const [textPosX, setTextPosX] = useState(50);
  const [textPosY, setTextPosY] = useState(50);
  const [textScale, setTextScale] = useState(1);
  const [textRotation, setTextRotation] = useState(0);

  const previewRef = useRef<HTMLDivElement>(null);

  // Gesture state
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    rect: DOMRect;
  } | null>(null);
  const pinchRef = useRef<{
    pointers: Map<number, { x: number; y: number }>;
    startDistance: number;
    startScale: number;
  }>({ pointers: new Map(), startDistance: 0, startScale: 1 });

  const mutation = useMutation({
    mutationFn: () => {
      const safeUrl = mediaUrl ? sanitizeImageUrl(mediaUrl) : null;
      return api.post("/stories", {
        mediaType: "IMAGE",
        mediaUrl: safeUrl || bgPreset.value,
        backgroundColor: !safeUrl ? bgPreset.value : null,
        textOverlay: textOverlay.trim() || null,
        visibility,
        textPosX: Math.round(textPosX * 100) / 100,
        textPosY: Math.round(textPosY * 100) / 100,
        textScale: Math.round(textScale * 1000) / 1000,
        textRotation: Math.round(textRotation * 10) / 10,
      });
    },
    onSuccess: () => {
      toast.success(t("storyPublished", { defaultValue: "Story published" }));
      void queryClient.invalidateQueries({ queryKey: ["stories"] });
      onCreated();
    },
    onError: (error) => {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  const canPublish = Boolean((mediaUrl && sanitizeImageUrl(mediaUrl)) || textOverlay.trim());

  const handleMediaChange = useCallback((url: string | null) => {
    setMediaUrl(url);
    setPickerOpen(false);
    if (url) setActiveTab("media");
  }, []);

  const textStyle = TEXT_STYLES[textStyleIndex]!;

  // ── Free-form gesture handlers (Pointer Events unify mouse + touch) ─────

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!textOverlay) return;
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);

    if (e.pointerType === "touch" && pinchRef.current.pointers.size > 0) {
      // second finger: start pinch
      pinchRef.current.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinchRef.current.pointers.size === 2) {
        const pts = Array.from(pinchRef.current.pointers.values());
        const dx = pts[0]!.x - pts[1]!.x;
        const dy = pts[0]!.y - pts[1]!.y;
        pinchRef.current.startDistance = Math.hypot(dx, dy);
        pinchRef.current.startScale = textScale;
      }
      dragRef.current = null;
      return;
    }

    const rect = previewRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: textPosX,
      originY: textPosY,
      rect,
    };
    if (e.pointerType === "touch") {
      pinchRef.current.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (pinchRef.current.pointers.has(e.pointerId)) {
      pinchRef.current.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Pinch
    if (pinchRef.current.pointers.size === 2) {
      const pts = Array.from(pinchRef.current.pointers.values());
      const dist = Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
      if (pinchRef.current.startDistance > 0) {
        const next = pinchRef.current.startScale * (dist / pinchRef.current.startDistance);
        setTextScale(Math.min(MAX_SCALE, Math.max(MIN_SCALE, next)));
      }
      return;
    }

    // Single-pointer drag
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const nextX = drag.originX + (dx / drag.rect.width) * 100;
    const nextY = drag.originY + (dy / drag.rect.height) * 100;
    // No clamping: user can move the text freely, even off-screen.
    setTextPosX(nextX);
    setTextPosY(nextY);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    pinchRef.current.pointers.delete(e.pointerId);
    if (dragRef.current?.pointerId === e.pointerId) {
      dragRef.current = null;
    }
    if (pinchRef.current.pointers.size < 2) {
      pinchRef.current.startDistance = 0;
    }
  };

  // Ctrl + wheel → scale (desktop convenience). Plain wheel + Shift → rotate.
  const handleWheel = (e: React.WheelEvent) => {
    if (!textOverlay) return;
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const next = textScale * (e.deltaY < 0 ? 1.05 : 0.95);
      setTextScale(Math.min(MAX_SCALE, Math.max(MIN_SCALE, next)));
    } else if (e.shiftKey) {
      e.preventDefault();
      setTextRotation((prev) => prev + (e.deltaY > 0 ? 5 : -5));
    }
  };

  // Keyboard nudges for fine control
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!textOverlay) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      const step = e.shiftKey ? 5 : 1;
      switch (e.key) {
        case "ArrowLeft":
          e.preventDefault();
          setTextPosX((v) => v - step);
          break;
        case "ArrowRight":
          e.preventDefault();
          setTextPosX((v) => v + step);
          break;
        case "ArrowUp":
          e.preventDefault();
          setTextPosY((v) => v - step);
          break;
        case "ArrowDown":
          e.preventDefault();
          setTextPosY((v) => v + step);
          break;
        case "[":
          e.preventDefault();
          setTextRotation((v) => v - 2);
          break;
        case "]":
          e.preventDefault();
          setTextRotation((v) => v + 2);
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [textOverlay]);

  const resetTextTransform = () => {
    setTextPosX(50);
    setTextPosY(50);
    setTextScale(1);
    setTextRotation(0);
  };

  return (
    <div className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/90 p-2 backdrop-blur-sm sm:p-4">
      <div className="relative flex max-h-[96dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-card shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b px-4 py-3 sm:px-5 sm:py-4">
          <h2 className="text-base font-bold sm:text-lg">
            {t("createStory", { defaultValue: "Create Story" })}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Preview */}
        <div className="shrink-0 p-3 sm:p-5">
          <div
            ref={previewRef}
            className="relative mx-auto flex h-[38dvh] max-h-[420px] w-full touch-none select-none items-center justify-center overflow-hidden rounded-xl border shadow-lg sm:h-[42dvh]"
            style={{ background: mediaUrl ? "#000" : bgPreset.value }}
            onWheel={handleWheel}
          >
            {mediaUrl && sanitizeImageUrl(mediaUrl) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={mediaUrl}
                alt=""
                className="h-full w-full object-contain"
                draggable={false}
              />
            ) : null}

            {textOverlay && (
              <p
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className={cn(
                  "absolute max-w-[90%] cursor-grab whitespace-pre-wrap text-center text-lg text-white drop-shadow-lg active:cursor-grabbing sm:text-xl",
                  "touch-none select-none",
                  textStyle.className,
                )}
                style={{
                  left: `${textPosX}%`,
                  top: `${textPosY}%`,
                  transform: `translate(-50%, -50%) scale(${textScale}) rotate(${textRotation}deg)`,
                  transformOrigin: "center",
                }}
              >
                {textOverlay}
              </p>
            )}

            {!mediaUrl && !textOverlay && (
              <div className="flex flex-col items-center gap-2 text-white/60">
                <Sparkles className="h-7 w-7 sm:h-8 sm:w-8" aria-hidden="true" />
                <p className="text-xs sm:text-sm">
                  {t("addPhotoOrText", { defaultValue: "Add a photo or text" })}
                </p>
              </div>
            )}
          </div>

          {/* Tiny gesture hint + reset (only when text exists) */}
          {textOverlay && (
            <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Move className="h-3 w-3" aria-hidden="true" />
                {t("textGestureHint", {
                  defaultValue: "Drag · Pinch to resize · Shift+wheel rotates",
                })}
              </span>
              <button
                type="button"
                onClick={resetTextTransform}
                className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 hover:border-primary/40"
              >
                <RotateCw className="h-3 w-3" aria-hidden="true" />
                {t("resetText", { defaultValue: "Reset" })}
              </button>
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="flex shrink-0 border-t">
          {[
            {
              key: "media" as const,
              icon: ImagePlus,
              label: t("media", { defaultValue: "Media" }),
            },
            { key: "text" as const, icon: Type, label: t("text", { defaultValue: "Text" }) },
            {
              key: "bg" as const,
              icon: Palette,
              label: t("background", { defaultValue: "Background" }),
            },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                "flex flex-1 items-center justify-center gap-2 py-3 text-sm font-medium transition-colors",
                activeTab === tab.key
                  ? "border-b-2 border-primary text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <tab.icon className="h-4 w-4" aria-hidden="true" />
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab content */}
        <div className="min-h-0 flex-1 overflow-y-auto border-t p-4 sm:p-5">
          {activeTab === "media" && (
            <div className="space-y-3">
              <Button variant="outline" className="w-full" onClick={() => setPickerOpen((v) => !v)}>
                <ImagePlus className="me-2 h-4 w-4" aria-hidden="true" />
                {mediaUrl
                  ? t("changeImage", { defaultValue: "Change Image" })
                  : t("addImage", { defaultValue: "Add Image" })}
              </Button>
              {mediaUrl && (
                <Button
                  variant="ghost"
                  className="w-full text-destructive"
                  onClick={() => setMediaUrl(null)}
                >
                  {t("removeImage", { defaultValue: "Remove Image" })}
                </Button>
              )}
              {pickerOpen && (
                <MediaPicker
                  kind="IMAGE"
                  label={t("uploadImage", { defaultValue: "Upload Image" })}
                  aspect="9 / 16"
                  value={mediaUrl}
                  onChange={handleMediaChange}
                />
              )}
            </div>
          )}

          {activeTab === "text" && (
            <div className="space-y-4">
              <div className="relative">
                <Input
                  value={textOverlay}
                  onChange={(e) => setTextOverlay(e.target.value.slice(0, MAX_TEXT_LENGTH))}
                  placeholder={t("storyTextPlaceholder", { defaultValue: "Write something..." })}
                  maxLength={MAX_TEXT_LENGTH}
                  className="pe-14"
                />
                <span className="absolute end-3 top-1/2 -translate-y-1/2 text-xs tabular-nums text-muted-foreground">
                  {textOverlay.length}/{MAX_TEXT_LENGTH}
                </span>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  {t("textStyle", { defaultValue: "Text Style" })}
                </p>
                <div className="flex flex-wrap gap-2">
                  {TEXT_STYLES.map((style, index) => (
                    <button
                      key={style.name}
                      type="button"
                      onClick={() => setTextStyleIndex(index)}
                      className={cn(
                        "rounded-lg border px-3 py-2 text-xs transition-all",
                        index === textStyleIndex
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border hover:border-primary/50",
                      )}
                    >
                      <span className={style.className}>{style.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === "bg" && !mediaUrl && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                {t("chooseBackground", { defaultValue: "Choose Background" })}
              </p>
              <div className="grid grid-cols-4 gap-2">
                {BG_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setBgPreset(preset)}
                    title={preset.name}
                    className={cn(
                      "aspect-square rounded-lg border-2 transition-all",
                      bgPreset.value === preset.value
                        ? "scale-105 border-primary shadow-md"
                        : "border-transparent hover:border-primary/50",
                    )}
                    style={{ background: preset.value }}
                  />
                ))}
              </div>
            </div>
          )}

          {activeTab === "bg" && mediaUrl && (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {t("bgDisabledWithImage", {
                defaultValue: "Background is disabled when an image is selected",
              })}
            </p>
          )}
        </div>

        {/* Visibility selector */}
        <div className="shrink-0 border-t px-4 py-2.5 sm:px-5">
          <div className="flex items-center gap-2">
            <Shield className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            <span className="text-[11px] font-medium text-muted-foreground">
              {t("storyVisibilityLabel", { defaultValue: "Who can see this?" })}
            </span>
            <div className="ms-auto flex items-center gap-1">
              {VISIBILITY_OPTIONS.map((opt) => {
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
                      "inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] transition-colors",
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
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-t px-4 py-3 sm:px-5 sm:py-4">
          <Button variant="ghost" onClick={onClose}>
            {t("cancel", { defaultValue: "Cancel" })}
          </Button>
          <Button
            onClick={() => mutation.mutate()}
            loading={mutation.isPending}
            disabled={!canPublish}
          >
            <Sparkles className="me-1.5 h-4 w-4" aria-hidden="true" />
            {t("publishStory", { defaultValue: "Publish Story" })}
          </Button>
        </div>
      </div>
    </div>
  );
}
