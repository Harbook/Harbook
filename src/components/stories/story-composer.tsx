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
  Music,
  Wand2,
  SmilePlus,
  Trash2,
  Play,
  Square,
} from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MediaPicker } from "@/components/shared/media-picker";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { sanitizeImageUrl } from "@/lib/url";
import { storyMusic } from "@/lib/story-music";
import {
  STORY_FONTS,
  STORY_TEXT_COLORS,
  STORY_FILTERS,
  STORY_ANIMATIONS,
  STORY_MUSIC_TRACKS,
  STICKER_GROUPS,
  MAX_STICKERS,
  STICKER_MIN_SCALE,
  STICKER_MAX_SCALE,
  TEXT_MIN_SCALE,
  TEXT_MAX_SCALE,
  DEFAULT_TEXT_COLOR,
} from "@/config/story-studio";
import "./story-studio.css";

interface StoryComposerProps {
  onClose(): void;
  onCreated(): void;
  /** CHANGE (story-studio): active story count so the UI can show X/10. */
  activeCount?: number;
}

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

type StoryVisibility = "PUBLIC" | "FOLLOWERS" | "PRIVATE";
const VISIBILITY_OPTIONS: Array<{ value: StoryVisibility; icon: typeof Globe }> = [
  { value: "PUBLIC", icon: Globe },
  { value: "FOLLOWERS", icon: Users },
  { value: "PRIVATE", icon: Lock },
];

const MAX_TEXT_LENGTH = 200;
const MAX_ACTIVE_STORIES = 10;

interface Transform {
  x: number;
  y: number;
  scale: number;
  rotation: number;
}
interface StickerLayer extends Transform {
  id: string;
  emoji: string;
}
type Selection = { kind: "text" } | { kind: "sticker"; id: string } | null;
type Tab = "media" | "text" | "bg" | "stickers" | "fx" | "music";

const DEFAULT_TRANSFORM: Transform = { x: 50, y: 50, scale: 1, rotation: 0 };

export function StoryComposer({ onClose, onCreated, activeCount = 0 }: StoryComposerProps) {
  const t = useTranslations("social");
  const tRoot = useTranslations();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [textOverlay, setTextOverlay] = useState("");
  const [bgPreset, setBgPreset] = useState(BG_PRESETS[0]!);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<Tab>("media");
  const [visibility, setVisibility] = useState<StoryVisibility>("FOLLOWERS");

  // CHANGE (story-studio): creative state.
  const [textTransform, setTextTransform] = useState<Transform>(DEFAULT_TRANSFORM);
  const [textColor, setTextColor] = useState<string>(DEFAULT_TEXT_COLOR);
  const [textFontId, setTextFontId] = useState("classic");
  const [filterId, setFilterId] = useState("none");
  const [animationId, setAnimationId] = useState("none");
  const [musicId, setMusicId] = useState<string | null>(null);
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [stickers, setStickers] = useState<StickerLayer[]>([]);
  const [selected, setSelected] = useState<Selection>(null);
  const stickerSeq = useRef(0);

  const previewRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    target: Selection;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    rect: DOMRect;
  } | null>(null);
  const pinchRef = useRef<{
    pointers: Map<number, { x: number; y: number }>;
    target: Selection;
    startDistance: number;
    startScale: number;
    startAngle: number;
    startRotation: number;
  }>({
    pointers: new Map(),
    target: null,
    startDistance: 0,
    startScale: 1,
    startAngle: 0,
    startRotation: 0,
  });

  const font = STORY_FONTS.find((f) => f.id === textFontId) ?? STORY_FONTS[0]!;
  const filter = STORY_FILTERS.find((f) => f.id === filterId) ?? STORY_FILTERS[0]!;
  const animation = STORY_ANIMATIONS.find((a) => a.id === animationId) ?? STORY_ANIMATIONS[0]!;
  const safeMedia = mediaUrl ? sanitizeImageUrl(mediaUrl) : null;
  const atLimit = activeCount >= MAX_ACTIVE_STORIES;

  // Stop any music preview when the studio unmounts.
  useEffect(() => {
    storyMusic.installUnlock();
    return () => storyMusic.stop();
  }, []);

  const mutation = useMutation({
    mutationFn: () =>
      api.post("/stories", {
        mediaType: "IMAGE",
        mediaUrl: safeMedia || bgPreset.value,
        backgroundColor: !safeMedia ? bgPreset.value : null,
        textOverlay: textOverlay.trim() || null,
        visibility,
        textPosX: Math.round(textTransform.x * 100) / 100,
        textPosY: Math.round(textTransform.y * 100) / 100,
        textScale: Math.round(textTransform.scale * 1000) / 1000,
        textRotation: Math.round(textTransform.rotation * 10) / 10,
        textColor,
        textFont: textFontId,
        musicTrack: musicId,
        mediaFilter: filterId === "none" ? null : filterId,
        mediaAnimation: animationId === "none" ? null : animationId,
        stickers: stickers.map((s) => ({
          emoji: s.emoji,
          x: Math.round(s.x * 100) / 100,
          y: Math.round(s.y * 100) / 100,
          scale: Math.round(s.scale * 1000) / 1000,
          rotation: Math.round(s.rotation * 10) / 10,
        })),
      }),
    onSuccess: () => {
      storyMusic.stop();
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

  const canPublish = Boolean(safeMedia || textOverlay.trim() || stickers.length > 0) && !atLimit;

  const handleMediaChange = useCallback((url: string | null) => {
    setMediaUrl(url);
    setPickerOpen(false);
    if (url) setActiveTab("media");
  }, []);

  // ── Unified layer transforms (text + stickers share one gesture system) ──
  const getTransform = (sel: Selection): Transform | null => {
    if (!sel) return null;
    if (sel.kind === "text") return textTransform;
    return stickers.find((s) => s.id === sel.id) ?? null;
  };
  const setTransform = (sel: Selection, patch: Partial<Transform>) => {
    if (!sel) return;
    if (sel.kind === "text") {
      setTextTransform((prev) => ({ ...prev, ...patch }));
    } else {
      setStickers((prev) => prev.map((s) => (s.id === sel.id ? { ...s, ...patch } : s)));
    }
  };
  const scaleBounds = (sel: Selection): [number, number] =>
    sel?.kind === "sticker"
      ? [STICKER_MIN_SCALE, STICKER_MAX_SCALE]
      : [TEXT_MIN_SCALE, TEXT_MAX_SCALE];

  const handleLayerPointerDown = (e: React.PointerEvent, sel: NonNullable<Selection>) => {
    e.stopPropagation();
    setSelected(sel);
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const current = getTransform(sel);
    if (!current) return;

    if (e.pointerType === "touch" && pinchRef.current.pointers.size > 0) {
      pinchRef.current.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinchRef.current.pointers.size === 2) {
        const pts = Array.from(pinchRef.current.pointers.values());
        const dx = pts[0]!.x - pts[1]!.x;
        const dy = pts[0]!.y - pts[1]!.y;
        pinchRef.current = {
          ...pinchRef.current,
          target: sel,
          startDistance: Math.hypot(dx, dy),
          startScale: current.scale,
          startAngle: Math.atan2(dy, dx),
          startRotation: current.rotation,
        };
      }
      dragRef.current = null;
      return;
    }

    const rect = previewRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragRef.current = {
      pointerId: e.pointerId,
      target: sel,
      startX: e.clientX,
      startY: e.clientY,
      originX: current.x,
      originY: current.y,
      rect,
    };
    if (e.pointerType === "touch") {
      pinchRef.current.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
  };

  const handleLayerPointerMove = (e: React.PointerEvent) => {
    if (pinchRef.current.pointers.has(e.pointerId)) {
      pinchRef.current.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (pinchRef.current.pointers.size === 2 && pinchRef.current.target) {
      const pts = Array.from(pinchRef.current.pointers.values());
      const dx = pts[0]!.x - pts[1]!.x;
      const dy = pts[0]!.y - pts[1]!.y;
      const dist = Math.hypot(dx, dy);
      const [min, max] = scaleBounds(pinchRef.current.target);
      if (pinchRef.current.startDistance > 0) {
        const nextScale = Math.min(
          max,
          Math.max(min, pinchRef.current.startScale * (dist / pinchRef.current.startDistance)),
        );
        // CHANGE (story-studio): two-finger twist now rotates the layer too.
        const angle = Math.atan2(dy, dx);
        const deltaDeg = ((angle - pinchRef.current.startAngle) * 180) / Math.PI;
        setTransform(pinchRef.current.target, {
          scale: nextScale,
          rotation: pinchRef.current.startRotation + deltaDeg,
        });
      }
      return;
    }
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    setTransform(drag.target, {
      x: drag.originX + (dx / drag.rect.width) * 100,
      y: drag.originY + (dy / drag.rect.height) * 100,
    });
  };

  const handleLayerPointerUp = (e: React.PointerEvent) => {
    pinchRef.current.pointers.delete(e.pointerId);
    if (dragRef.current?.pointerId === e.pointerId) dragRef.current = null;
    if (pinchRef.current.pointers.size < 2) pinchRef.current.startDistance = 0;
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (!selected) return;
    const current = getTransform(selected);
    if (!current) return;
    const [min, max] = scaleBounds(selected);
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      setTransform(selected, {
        scale: Math.min(max, Math.max(min, current.scale * (e.deltaY < 0 ? 1.05 : 0.95))),
      });
    } else if (e.shiftKey) {
      e.preventDefault();
      setTransform(selected, { rotation: current.rotation + (e.deltaY > 0 ? 5 : -5) });
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!selected) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      const current = getTransform(selected);
      if (!current) return;
      const step = e.shiftKey ? 5 : 1;
      switch (e.key) {
        case "ArrowLeft":
          e.preventDefault();
          setTransform(selected, { x: current.x - step });
          break;
        case "ArrowRight":
          e.preventDefault();
          setTransform(selected, { x: current.x + step });
          break;
        case "ArrowUp":
          e.preventDefault();
          setTransform(selected, { y: current.y - step });
          break;
        case "ArrowDown":
          e.preventDefault();
          setTransform(selected, { y: current.y + step });
          break;
        case "[":
          e.preventDefault();
          setTransform(selected, { rotation: current.rotation - 2 });
          break;
        case "]":
          e.preventDefault();
          setTransform(selected, { rotation: current.rotation + 2 });
          break;
        case "Delete":
        case "Backspace":
          if (selected.kind === "sticker") {
            e.preventDefault();
            setStickers((prev) => prev.filter((s) => s.id !== selected.id));
            setSelected(null);
          }
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, textTransform, stickers]);

  const resetSelected = () => {
    if (selected) setTransform(selected, DEFAULT_TRANSFORM);
    else setTextTransform(DEFAULT_TRANSFORM);
  };

  const addSticker = (emoji: string) => {
    if (stickers.length >= MAX_STICKERS) {
      toast.warning(t("stickerLimit", { defaultValue: "Maximum stickers reached" }));
      return;
    }
    const id = `st-${++stickerSeq.current}`;
    setStickers((prev) => [
      ...prev,
      { id, emoji, ...DEFAULT_TRANSFORM, x: 30 + prev.length * 5, y: 40 + prev.length * 4 },
    ]);
    setSelected({ kind: "sticker", id });
  };

  const deleteSelectedSticker = () => {
    if (selected?.kind !== "sticker") return;
    setStickers((prev) => prev.filter((s) => s.id !== selected.id));
    setSelected(null);
  };

  const togglePreview = (id: string) => {
    if (previewingId === id) {
      storyMusic.stop();
      setPreviewingId(null);
    } else {
      storyMusic.start(id);
      setPreviewingId(id);
    }
  };

  const layerStyle = (tr: Transform): React.CSSProperties => ({
    left: `${tr.x}%`,
    top: `${tr.y}%`,
    transform: `translate(-50%, -50%) scale(${tr.scale}) rotate(${tr.rotation}deg)`,
    transformOrigin: "center",
  });

  const tabs: Array<{ key: Tab; icon: typeof Type; label: string }> = [
    { key: "media", icon: ImagePlus, label: t("media", { defaultValue: "Media" }) },
    { key: "text", icon: Type, label: t("text", { defaultValue: "Text" }) },
    { key: "bg", icon: Palette, label: t("background", { defaultValue: "Background" }) },
    { key: "stickers", icon: SmilePlus, label: t("stickers", { defaultValue: "Stickers" }) },
    { key: "fx", icon: Wand2, label: t("effects", { defaultValue: "Effects" }) },
    { key: "music", icon: Music, label: t("music", { defaultValue: "Music" }) },
  ];

  return (
    <div className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/90 p-2 backdrop-blur-sm sm:p-4">
      <div className="relative flex max-h-[96dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-card shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b px-4 py-3 sm:px-5 sm:py-4">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold sm:text-lg">
              {t("createStory", { defaultValue: "Create Story" })}
            </h2>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] tabular-nums text-muted-foreground">
              {activeCount}/{MAX_ACTIVE_STORIES}
            </span>
          </div>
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
            style={{ background: safeMedia ? "#000" : bgPreset.value }}
            onWheel={handleWheel}
            onPointerDown={() => setSelected(null)}
          >
            {safeMedia ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={`${safeMedia}-${animationId}`}
                src={safeMedia}
                alt=""
                draggable={false}
                className={cn("h-full w-full object-contain", animation.className)}
                style={{ filter: filter.css }}
              />
            ) : (
              <div className="absolute inset-0" style={{ filter: filter.css }} aria-hidden="true" />
            )}

            {textOverlay && (
              <p
                onPointerDown={(e) => handleLayerPointerDown(e, { kind: "text" })}
                onPointerMove={handleLayerPointerMove}
                onPointerUp={handleLayerPointerUp}
                onPointerCancel={handleLayerPointerUp}
                className={cn(
                  "hb-story-layer absolute max-w-[90%] cursor-grab whitespace-pre-wrap text-center text-lg drop-shadow-lg active:cursor-grabbing sm:text-xl",
                  font.className,
                  selected?.kind === "text" && "hb-story-layer-selected",
                )}
                style={{ ...layerStyle(textTransform), color: textColor, ...(font.style ?? {}) }}
              >
                {textOverlay}
              </p>
            )}

            {stickers.map((s) => (
              <span
                key={s.id}
                onPointerDown={(e) => handleLayerPointerDown(e, { kind: "sticker", id: s.id })}
                onPointerMove={handleLayerPointerMove}
                onPointerUp={handleLayerPointerUp}
                onPointerCancel={handleLayerPointerUp}
                className={cn(
                  "hb-story-layer absolute cursor-grab text-4xl leading-none active:cursor-grabbing",
                  selected?.kind === "sticker" && selected.id === s.id && "hb-story-layer-selected",
                )}
                style={layerStyle(s)}
              >
                {s.emoji}
              </span>
            ))}

            {!safeMedia && !textOverlay && stickers.length === 0 && (
              <div className="flex flex-col items-center gap-2 text-white/60">
                <Sparkles className="h-7 w-7 sm:h-8 sm:w-8" aria-hidden="true" />
                <p className="text-xs sm:text-sm">
                  {t("addPhotoOrText", { defaultValue: "Add a photo or text" })}
                </p>
              </div>
            )}
          </div>

          {(textOverlay || stickers.length > 0) && (
            <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Move className="h-3 w-3" aria-hidden="true" />
                {t("textGestureHint", { defaultValue: "Drag · Pinch to resize · Twist to rotate" })}
              </span>
              <span className="flex items-center gap-1">
                {selected?.kind === "sticker" && (
                  <button
                    type="button"
                    onClick={deleteSelectedSticker}
                    className="inline-flex items-center gap-1 rounded-full border border-destructive/40 px-2 py-0.5 text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    {t("deleteSticker", { defaultValue: "Delete" })}
                  </button>
                )}
                <button
                  type="button"
                  onClick={resetSelected}
                  className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 hover:border-primary/40"
                >
                  <RotateCw className="h-3 w-3" aria-hidden="true" />
                  {t("resetText", { defaultValue: "Reset" })}
                </button>
              </span>
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="no-scrollbar flex shrink-0 overflow-x-auto border-t">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                "flex min-w-[64px] flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium transition-colors sm:flex-row sm:gap-1.5 sm:text-xs",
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
        <div className="hb-scroll min-h-0 flex-1 overflow-y-auto border-t p-4 sm:p-5">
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
                  onChange={(e) => {
                    setTextOverlay(e.target.value.slice(0, MAX_TEXT_LENGTH));
                    if (e.target.value) setSelected({ kind: "text" });
                  }}
                  placeholder={t("storyTextPlaceholder", { defaultValue: "Write something..." })}
                  maxLength={MAX_TEXT_LENGTH}
                  className="pe-14"
                />
                <span className="absolute end-3 top-1/2 -translate-y-1/2 text-xs tabular-nums text-muted-foreground">
                  {textOverlay.length}/{MAX_TEXT_LENGTH}
                </span>
              </div>

              {/* CHANGE (story-studio): font catalog grew from 4 to 10. */}
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  {t("textStyle", { defaultValue: "Text Style" })}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {STORY_FONTS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setTextFontId(f.id)}
                      className={cn(
                        "rounded-lg border px-3 py-2 text-xs transition-all",
                        f.id === textFontId
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border hover:border-primary/50",
                      )}
                    >
                      <span className={f.className} style={f.style}>
                        {f.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* CHANGE (story-studio): text color — palette + custom picker. */}
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  {t("textColor", { defaultValue: "Text Color" })}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {STORY_TEXT_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setTextColor(c)}
                      aria-label={c}
                      aria-pressed={textColor === c}
                      className={cn(
                        "h-7 w-7 rounded-full border-2 transition-transform hover:scale-110",
                        textColor === c
                          ? "scale-110 border-primary ring-2 ring-primary/30"
                          : "border-border",
                      )}
                      style={{ background: c }}
                    />
                  ))}
                  <label className="relative inline-flex h-7 w-7 cursor-pointer items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-border text-[10px] font-bold text-muted-foreground hover:border-primary/50">
                    🎨
                    <input
                      type="color"
                      value={textColor}
                      onChange={(e) => setTextColor(e.target.value)}
                      className="absolute inset-0 cursor-pointer opacity-0"
                      aria-label={t("customColor", { defaultValue: "Custom color" })}
                    />
                  </label>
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

          {activeTab === "stickers" && (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">
                {t("stickerHint", {
                  defaultValue: "Tap to add · drag, pinch and twist on the preview",
                })}
                <span className="ms-2 tabular-nums">
                  {stickers.length}/{MAX_STICKERS}
                </span>
              </p>
              {STICKER_GROUPS.map((group) => (
                <div key={group.label}>
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {group.label}
                  </p>
                  <div className="grid grid-cols-8 gap-1">
                    {group.emojis.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => addSticker(emoji)}
                        className="rounded-lg p-1.5 text-2xl transition-transform hover:scale-125 hover:bg-accent active:scale-95"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === "fx" && (
            <div className="space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  {t("filters", { defaultValue: "Filters" })}
                </p>
                <div className="grid grid-cols-5 gap-2">
                  {STORY_FILTERS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFilterId(f.id)}
                      className={cn(
                        "overflow-hidden rounded-lg border-2 transition-all",
                        f.id === filterId
                          ? "border-primary ring-2 ring-primary/30"
                          : "border-transparent hover:border-primary/50",
                      )}
                    >
                      <span
                        className="block aspect-square w-full"
                        style={{
                          background: safeMedia ? undefined : bgPreset.value,
                          filter: f.css,
                        }}
                      >
                        {safeMedia && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={safeMedia} alt="" className="h-full w-full object-cover" />
                        )}
                      </span>
                      <span className="block truncate bg-card px-0.5 py-0.5 text-center text-[8px]">
                        {f.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  {t("animation", { defaultValue: "Motion" })}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {STORY_ANIMATIONS.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setAnimationId(a.id)}
                      aria-pressed={a.id === animationId}
                      className={cn(
                        "rounded-full border px-3 py-1.5 text-xs transition-colors",
                        a.id === animationId
                          ? "border-primary bg-primary/10 text-primary"
                          : "text-muted-foreground hover:border-primary/40",
                      )}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === "music" && (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">
                {t("musicHint", {
                  defaultValue: "Generated in-app · no downloads, plays while your story is viewed",
                })}
              </p>
              <button
                type="button"
                onClick={() => {
                  setMusicId(null);
                  storyMusic.stop();
                  setPreviewingId(null);
                }}
                className={cn(
                  "flex w-full items-center gap-3 rounded-lg border p-3 text-sm transition-colors",
                  musicId === null
                    ? "border-primary bg-primary/10 text-primary"
                    : "hover:border-primary/40",
                )}
              >
                <Square className="h-4 w-4" aria-hidden="true" />
                {t("noMusic", { defaultValue: "No music" })}
              </button>
              {STORY_MUSIC_TRACKS.map((track) => (
                <div
                  key={track.id}
                  className={cn(
                    "flex items-center gap-3 rounded-lg border p-3 transition-colors",
                    musicId === track.id
                      ? "border-primary bg-primary/10"
                      : "hover:border-primary/40",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setMusicId(track.id)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-start"
                  >
                    <span className="text-xl">{track.emoji}</span>
                    <span
                      className={cn(
                        "truncate text-sm font-medium",
                        musicId === track.id && "text-primary",
                      )}
                    >
                      {track.label}
                    </span>
                  </button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 shrink-0"
                    onClick={() => togglePreview(track.id)}
                    aria-label={
                      previewingId === track.id
                        ? t("stopPreview", { defaultValue: "Stop preview" })
                        : t("playPreview", { defaultValue: "Play preview" })
                    }
                  >
                    {previewingId === track.id ? (
                      <Square className="h-4 w-4 text-primary" aria-hidden="true" />
                    ) : (
                      <Play className="h-4 w-4" aria-hidden="true" />
                    )}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Visibility */}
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
          <div className="flex items-center gap-2">
            {atLimit && (
              <span className="text-[10px] text-destructive">
                {t("storyLimitReached", { defaultValue: "Story limit reached (10)" })}
              </span>
            )}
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
    </div>
  );
}
