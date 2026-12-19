"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useMutation } from "@tanstack/react-query";
import { Check, Dices, Download, Loader2, RotateCcw, Sparkles, Wand2 } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { QuotaBar } from "./quota-bar";
import { useQuota } from "@/hooks/use-quota";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
// CHANGE (security/dom-xss): central URL sanitizer.
import { sanitizeImageUrl } from "@/lib/url";
import { Card, CardContent } from "../ui/card";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { Textarea } from "../ui/textarea";

type CoverStyle =
  "literary" | "noir" | "fantasy" | "scifi" | "minimal" | "botanical" | "editorial" | "abstract";
type CoverMood = "warm" | "cool" | "moody" | "bright" | "monochrome" | "saturated";
type Aspect = "2:3" | "1:1" | "3:4" | "16:9";

export interface CoverStudioProps {
  title: string;
  excerpt?: string | null;
  category?: string | null;
  currentCoverUrl?: string | null;
  onApply(url: string): void;
  className?: string;
}

interface CoverResponse {
  cover: {
    coverUrl: string;
    thumbnailUrl: string;
    seed: number;
    prompt: string;
    width: number;
    height: number;
    latencyMs: number;
    quota: { requestsRemaining: number; tokensRemaining: number };
  };
}

const STYLES: CoverStyle[] = [
  "literary",
  "noir",
  "fantasy",
  "scifi",
  "minimal",
  "botanical",
  "editorial",
  "abstract",
];
const MOODS: CoverMood[] = ["warm", "cool", "moody", "bright", "monochrome", "saturated"];
const ASPECTS: Record<Aspect, { width: number; height: number; css: string }> = {
  "2:3": { width: 1024, height: 1536, css: "2 / 3" },
  "1:1": { width: 1024, height: 1024, css: "1 / 1" },
  "3:4": { width: 1024, height: 1365, css: "3 / 4" },
  "16:9": { width: 1536, height: 864, css: "16 / 9" },
};

const DEFAULTS = {
  style: "literary" as CoverStyle,
  mood: "moody" as CoverMood,
  aspect: "2:3" as Aspect,
  steps: 28,
  guidance: 7,
  seed: 0,
  warmth: 0,
  contrast: 100,
  saturation: 100,
  vignette: 22,
  grain: 14,
};

function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  suffix,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange(value: number): void;
}) {
  return (
    <label className="block space-y-1">
      <span className="flex items-baseline justify-between text-[11px]">
        <span className="font-medium text-muted-foreground">{label}</span>
        <span className="font-semibold tabular-nums">
          {value}
          {suffix}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="cover-slider h-1.5 w-full cursor-pointer appearance-none rounded-full bg-muted"
      />
    </label>
  );
}

export function CoverStudio({
  title,
  excerpt,
  category,
  currentCoverUrl,
  onApply,
  className,
}: CoverStudioProps) {
  const t = useTranslations("cover");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const { quota, isLoading: quotaLoading, applyUsage, refetch } = useQuota();

  const [style, setStyle] = useState<CoverStyle>(DEFAULTS.style);
  const [mood, setMood] = useState<CoverMood>(DEFAULTS.mood);
  const [aspect, setAspect] = useState<Aspect>(DEFAULTS.aspect);
  const [steps, setSteps] = useState(DEFAULTS.steps);
  const [guidance, setGuidance] = useState(DEFAULTS.guidance);
  const [seed, setSeed] = useState(DEFAULTS.seed);
  const [negative, setNegative] = useState("");
  const [customPrompt, setCustomPrompt] = useState("");

  const [warmth, setWarmth] = useState(DEFAULTS.warmth);
  const [contrast, setContrast] = useState(DEFAULTS.contrast);
  const [saturation, setSaturation] = useState(DEFAULTS.saturation);
  const [vignette, setVignette] = useState(DEFAULTS.vignette);
  const [grain, setGrain] = useState(DEFAULTS.grain);

  const [imageUrl, setImageUrl] = useState<string | null>(currentCoverUrl ?? null);
  const [meta, setMeta] = useState<{
    seed: number;
    width: number;
    height: number;
    latencyMs: number;
  } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (currentCoverUrl) setImageUrl(currentCoverUrl);
  }, [currentCoverUrl]);

  const filter = useMemo(
    () =>
      `contrast(${contrast}%) saturate(${saturation}%) sepia(${Math.max(0, warmth)}%) hue-rotate(${warmth < 0 ? warmth * 0.6 : 0}deg)`,
    [contrast, saturation, warmth],
  );

  const generate = useMutation({
    mutationFn: () =>
      api.post<CoverResponse>("/covers/generate", {
        title,
        excerpt: excerpt ?? undefined,
        category: category ?? undefined,
        style,
        mood,
        prompt: customPrompt.trim() || undefined,
        negativePrompt: negative.trim() || undefined,
        width: ASPECTS[aspect].width,
        height: ASPECTS[aspect].height,
        steps,
        guidanceScale: guidance,
        ...(seed > 0 ? { seed } : {}),
      }),
    onSuccess: ({ cover }) => {
      setImageUrl(cover.coverUrl);
      setMeta({
        seed: cover.seed,
        width: cover.width,
        height: cover.height,
        latencyMs: cover.latencyMs,
      });
      setSeed(cover.seed);
      applyUsage(cover.quota);
      toast.success(t("generated"));
    },
    onError: (error) => {
      toast.error(t("failed"), error instanceof ApiClientError ? error.message : undefined);
      void refetch();
    },
  });

  const randomize = () => {
    setStyle(STYLES[Math.floor(Math.random() * STYLES.length)]!);
    setMood(MOODS[Math.floor(Math.random() * MOODS.length)]!);
    setSteps(18 + Math.floor(Math.random() * 22));
    setGuidance(Number((4 + Math.random() * 8).toFixed(1)));
    setSeed(Math.floor(Math.random() * 2_147_483_647));
    setWarmth(Math.floor(Math.random() * 40) - 15);
    setContrast(90 + Math.floor(Math.random() * 35));
    setSaturation(80 + Math.floor(Math.random() * 60));
    setVignette(Math.floor(Math.random() * 45));
    setGrain(Math.floor(Math.random() * 30));
  };

  const resetAll = () => {
    setStyle(DEFAULTS.style);
    setMood(DEFAULTS.mood);
    setAspect(DEFAULTS.aspect);
    setSteps(DEFAULTS.steps);
    setGuidance(DEFAULTS.guidance);
    setSeed(DEFAULTS.seed);
    setWarmth(DEFAULTS.warmth);
    setContrast(DEFAULTS.contrast);
    setSaturation(DEFAULTS.saturation);
    setVignette(DEFAULTS.vignette);
    setGrain(DEFAULTS.grain);
    setNegative("");
    setCustomPrompt("");
  };

  /** Bakes the live filters into a real file so download matches the screen. */
  const download = useCallback(async () => {
    // CHANGE (security/dom-xss): refuse to load an unsafe URL into Image().
    const safeUrl = sanitizeImageUrl(imageUrl);
    if (!safeUrl) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    try {
      const image = new Image();
      image.crossOrigin = "anonymous";
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("load"));
        image.src = safeUrl;
      });

      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("context");

      ctx.filter = filter;
      ctx.drawImage(image, 0, 0);
      ctx.filter = "none";

      if (vignette > 0) {
        const gradient = ctx.createRadialGradient(
          canvas.width / 2,
          canvas.height / 2,
          Math.min(canvas.width, canvas.height) * 0.28,
          canvas.width / 2,
          canvas.height / 2,
          Math.max(canvas.width, canvas.height) * 0.75,
        );
        gradient.addColorStop(0, "rgba(0,0,0,0)");
        gradient.addColorStop(1, `rgba(0,0,0,${vignette / 100})`);
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      if (grain > 0) {
        const noise = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const amount = grain * 0.9;
        for (let index = 0; index < noise.data.length; index += 4) {
          const delta = (Math.random() - 0.5) * amount;
          noise.data[index] = Math.max(0, Math.min(255, noise.data[index]! + delta));
          noise.data[index + 1] = Math.max(0, Math.min(255, noise.data[index + 1]! + delta));
          noise.data[index + 2] = Math.max(0, Math.min(255, noise.data[index + 2]! + delta));
        }
        ctx.putImageData(noise, 0, 0);
      }

      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("encode");

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${title.replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase() || "cover"}-${meta?.seed ?? seed}.png`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success(t("downloaded"));
    } catch {
      toast.error(t("downloadFailed"));
    }
  }, [imageUrl, filter, vignette, grain, title, meta, seed, toast, t]);

  const disabled = quota ? !quota.enabled || quota.requestsRemaining <= 0 : false;

  // CHANGE (security/dom-xss): sanitize the preview URL once per render.
  const safePreview = sanitizeImageUrl(imageUrl);

  return (
    <Card className={cn("ink-card grain overflow-hidden", className)}>
      <div className="h-1 bg-gradient-to-r from-[hsl(var(--amber))] via-[hsl(var(--vermillion))] to-[hsl(var(--violet))]" />
      <CardContent className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-2 text-sm font-semibold tracking-tight">
              <Wand2 className="h-4 w-4 text-[hsl(var(--violet))]" aria-hidden="true" />
              {t("studio")}
            </h2>
            {meta && (
              <Badge variant="secondary" className="text-[10px] tabular-nums">
                {meta.width}×{meta.height} · {(meta.latencyMs / 1000).toFixed(1)}s
              </Badge>
            )}
          </div>

          <div
            className="relative mx-auto w-full max-w-sm overflow-hidden rounded-xl border bg-secondary shadow-xl"
            style={{ aspectRatio: ASPECTS[aspect].css }}
          >
            {safePreview ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={safePreview}
                  alt=""
                  className="h-full w-full object-cover transition-[filter] duration-200"
                  style={{ filter }}
                />
                <span
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background: `radial-gradient(circle at 50% 50%, transparent 30%, rgba(0,0,0,${vignette / 100}) 100%)`,
                  }}
                />
                <span
                  className="pointer-events-none absolute inset-0 mix-blend-overlay"
                  style={{
                    opacity: grain / 100,
                    backgroundImage:
                      "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='3'/%3E%3C/filter%3E%3Crect width='120' height='120' filter='url(%23n)'/%3E%3C/svg%3E\")",
                  }}
                />
                <span className="pointer-events-none absolute inset-x-0 bottom-0 p-4">
                  <span className="block font-serif text-lg font-bold leading-tight text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
                    {title}
                  </span>
                </span>
              </>
            ) : (
              <div className="aurora flex h-full w-full flex-col items-center justify-center gap-2 p-6 text-center">
                <Sparkles className="h-8 w-8 text-[hsl(var(--violet))]" aria-hidden="true" />
                <p className="text-xs text-muted-foreground">{t("emptyPreview")}</p>
              </div>
            )}

            {generate.isPending && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[hsl(var(--scrim)/0.78)] backdrop-blur-sm">
                <Loader2 className="h-8 w-8 animate-spin text-white" aria-hidden="true" />
                <p className="px-6 text-center text-xs font-medium text-white">{t("painting")}</p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              className="flex-1"
              onClick={() => generate.mutate()}
              loading={generate.isPending}
              disabled={disabled || !title.trim()}
            >
              <Sparkles className="me-1.5 h-4 w-4" aria-hidden="true" />
              {imageUrl ? t("regenerate") : t("generate")}
            </Button>
            <Button
              variant="outline"
              onClick={randomize}
              disabled={generate.isPending}
              aria-label={t("randomize")}
            >
              <Dices className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              variant="outline"
              onClick={resetAll}
              disabled={generate.isPending}
              aria-label={tCommon("retry")}
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>

          {imageUrl && (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" className="flex-1" onClick={() => onApply(imageUrl)}>
                <Check className="me-1.5 h-4 w-4" aria-hidden="true" />
                {t("useCover")}
              </Button>
              <Button variant="outline" onClick={() => void download()}>
                <Download className="me-1.5 h-4 w-4" aria-hidden="true" />
                {tCommon("download")}
              </Button>
            </div>
          )}

          {disabled && quota && (
            <p className="rounded-md bg-[hsl(var(--amber)/0.12)] px-3 py-2 text-xs text-[hsl(var(--amber))]">
              {quota.requestsRemaining <= 0 ? t("quotaExhausted") : tErrors("forbiddenDesc")}
            </p>
          )}
        </div>

        <div className="space-y-3 rounded-xl border bg-muted/30 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {t("controls")}
          </p>

          <Select value={style} onValueChange={(value) => setStyle(value as CoverStyle)}>
            <SelectTrigger label={t("style")} className="h-9 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STYLES.map((value) => (
                <SelectItem key={value} value={value}>
                  {t(`styles.${value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={mood} onValueChange={(value) => setMood(value as CoverMood)}>
            <SelectTrigger label={t("mood")} className="h-9 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MOODS.map((value) => (
                <SelectItem key={value} value={value}>
                  {t(`moods.${value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={aspect} onValueChange={(value) => setAspect(value as Aspect)}>
            <SelectTrigger label={t("aspect")} className="h-9 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(ASPECTS) as Aspect[]).map((value) => (
                <SelectItem key={value} value={value}>
                  {value}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Slider label={t("detail")} value={steps} min={10} max={50} onChange={setSteps} />
          <Slider
            label={t("adherence")}
            value={guidance}
            min={1}
            max={20}
            step={0.5}
            onChange={setGuidance}
          />
          <Slider
            label={t("warmth")}
            value={warmth}
            min={-30}
            max={60}
            suffix="%"
            onChange={setWarmth}
          />
          <Slider
            label={t("contrast")}
            value={contrast}
            min={60}
            max={160}
            suffix="%"
            onChange={setContrast}
          />
          <Slider
            label={t("saturation")}
            value={saturation}
            min={0}
            max={200}
            suffix="%"
            onChange={setSaturation}
          />
          <Slider
            label={t("vignette")}
            value={vignette}
            min={0}
            max={80}
            suffix="%"
            onChange={setVignette}
          />
          <Slider
            label={t("grain")}
            value={grain}
            min={0}
            max={60}
            suffix="%"
            onChange={setGrain}
          />

          <label className="block space-y-1">
            <span className="flex items-baseline justify-between text-[11px]">
              <span className="font-medium text-muted-foreground">{t("seed")}</span>
              <button
                type="button"
                onClick={() => setSeed(Math.floor(Math.random() * 2_147_483_647))}
                className="font-semibold text-primary hover:underline"
              >
                {t("shuffle")}
              </button>
            </span>
            <input
              type="number"
              min={0}
              max={2147483647}
              value={seed}
              onChange={(event) => setSeed(Math.max(0, Number(event.target.value)))}
              className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs tabular-nums"
            />
          </label>

          <Textarea
            label={t("customPrompt")}
            rows={2}
            value={customPrompt}
            onChange={(event) => setCustomPrompt(event.target.value)}
            placeholder={t("customPromptPlaceholder")}
            className="text-xs"
          />
          <Textarea
            label={t("negative")}
            rows={2}
            value={negative}
            onChange={(event) => setNegative(event.target.value)}
            placeholder={t("negativePlaceholder")}
            className="text-xs"
          />

          <div className="border-t pt-3">
            <QuotaBar quota={quota} loading={quotaLoading} />
          </div>
        </div>
      </CardContent>

      <canvas ref={canvasRef} className="hidden" />
    </Card>
  );
}
