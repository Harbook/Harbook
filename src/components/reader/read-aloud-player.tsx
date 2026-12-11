"use client";

import { useTranslations } from "next-intl";
import { Headphones, Pause, Play, SkipBack, SkipForward, Square, VolumeX } from "lucide-react";
import { useSpeech } from "@/hooks/use-speech";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

export interface ReadAloudPlayerProps {
  /** Plain text of the article, chapter or book description. */
  text: string;
  lang: string;
  title?: string;
  className?: string;
}

const RATES = [0.75, 1, 1.25, 1.5, 2];

/**
 * Read-aloud control built entirely on the browser speech engine.
 * No audio files, no network calls and no provider credentials: the voices
 * come from the reader's own device.
 */
export function ReadAloudPlayer({ text, lang, title, className }: ReadAloudPlayerProps) {
  const t = useTranslations("reader");
  const speech = useSpeech({ text, lang });

  // Nothing to offer when the engine is missing or the text is empty.
  if (!speech.supported || speech.chunkCount === 0) return null;

  const playing = speech.status === "playing";
  const started = speech.status !== "idle";

  return (
    <section className={cn("ink-card space-y-3 p-4", className)} aria-label={t("listenTitle")}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[hsl(var(--teal)/0.14)]">
          <Headphones className="teal-text h-5 w-5" aria-hidden="true" />
        </span>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{title ?? t("listenTitle")}</p>
          <p className="text-xs text-muted-foreground">
            {started
              ? t("chunkProgress", {
                  current: Math.min(speech.chunkIndex + 1, speech.chunkCount),
                  total: speech.chunkCount,
                })
              : t("listenHint")}
          </p>
        </div>

        <div className="flex items-center gap-1">
          {started && (
            <>
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9"
                onClick={speech.previous}
                disabled={speech.chunkIndex === 0}
                aria-label={t("previousSentence")}
              >
                <SkipBack className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9"
                onClick={speech.next}
                disabled={speech.chunkIndex >= speech.chunkCount - 1}
                aria-label={t("nextSentence")}
              >
                <SkipForward className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
              </Button>
            </>
          )}

          <Button
            size="sm"
            onClick={playing ? speech.pause : speech.play}
            aria-label={playing ? t("pause") : t("listen")}
          >
            {playing ? (
              <Pause className="me-1.5 h-4 w-4" aria-hidden="true" />
            ) : (
              <Play className="me-1.5 h-4 w-4" aria-hidden="true" />
            )}
            {playing ? t("pause") : started ? t("resume") : t("listen")}
          </Button>

          {started && (
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 text-destructive"
              onClick={speech.stop}
              aria-label={t("stop")}
            >
              <Square className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      {started && (
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-[hsl(var(--teal))] transition-all"
            style={{ width: `${Math.round(speech.progress * 100)}%` }}
          />
        </div>
      )}

      <div className="grid gap-3 border-t pt-3 sm:grid-cols-2">
        <Select
          value={String(speech.rate)}
          onValueChange={(value) => speech.setRate(Number(value))}
        >
          <SelectTrigger label={t("speed")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RATES.map((value) => (
              <SelectItem key={value} value={String(value)}>
                {value}×
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {speech.voices.length > 0 && (
          <Select value={speech.voiceId ?? undefined} onValueChange={speech.setVoiceId}>
            <SelectTrigger label={t("voice")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {speech.voices.map((voice) => (
                <SelectItem key={voice.id} value={voice.id}>
                  {voice.name} ({voice.lang})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {speech.missingVoice && (
        <p className="flex items-start gap-2 rounded-lg bg-[hsl(var(--amber)/0.1)] p-3 text-xs text-[hsl(var(--amber))]">
          <VolumeX className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t("noVoiceForLanguage")}</span>
        </p>
      )}
    </section>
  );
}
