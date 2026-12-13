"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export type SpeechStatus = "idle" | "playing" | "paused";

export interface SpeechVoiceOption {
  id: string;
  name: string;
  lang: string;
  isLocal: boolean;
}

export interface UseSpeechOptions {
  /** Plain text to read. Rich markup must be stripped before passing it in. */
  text: string;
  /** BCP-47 locale used to pick a matching voice, e.g. "ar" or "en". */
  lang: string;
  /** Words-per-minute multiplier. 1 is the engine default. */
  initialRate?: number;
  onEnd?(): void;
}

export interface UseSpeechResult {
  supported: boolean;
  status: SpeechStatus;
  voices: SpeechVoiceOption[];
  voiceId: string | null;
  /** True when the device has no voice for the requested language. */
  missingVoice: boolean;
  rate: number;
  chunkIndex: number;
  chunkCount: number;
  progress: number;
  play(): void;
  pause(): void;
  resume(): void;
  stop(): void;
  next(): void;
  previous(): void;
  setRate(rate: number): void;
  setVoiceId(id: string): void;
}

/**
 * Splits text into short chunks.
 *
 * Engines truncate or silently drop very long utterances, and a chunked queue
 * also gives us resumable progress and a reliable "current sentence" marker
 * without depending on the poorly supported boundary event.
 */
function splitIntoChunks(text: string, maxLength = 220): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];

  // Sentence terminators for both Latin and Arabic punctuation.
  const sentences = clean.match(/[^.!?؟؛،\n]+[.!?؟؛،]*\s*/g) ?? [clean];
  const chunks: string[] = [];
  let buffer = "";

  for (const sentence of sentences) {
    if (buffer && (buffer + sentence).length > maxLength) {
      chunks.push(buffer.trim());
      buffer = sentence;
    } else {
      buffer += sentence;
    }
  }
  if (buffer.trim()) chunks.push(buffer.trim());

  // A block without any punctuation still needs a hard ceiling.
  return chunks.flatMap((chunk) => {
    if (chunk.length <= maxLength * 1.5) return [chunk];
    const words = chunk.split(" ");
    const parts: string[] = [];
    let current = "";
    for (const word of words) {
      if (current && (current + " " + word).length > maxLength) {
        parts.push(current);
        current = word;
      } else {
        current = current ? `${current} ${word}` : word;
      }
    }
    if (current) parts.push(current);
    return parts;
  });
}

function localeTag(lang: string): string {
  return lang.toLowerCase().startsWith("ar")
    ? "ar"
    : lang.toLowerCase().startsWith("en")
      ? "en"
      : lang;
}

export function useSpeech({
  text,
  lang,
  initialRate = 1,
  onEnd,
}: UseSpeechOptions): UseSpeechResult {
  const [supported, setSupported] = useState(false);
  const [status, setStatus] = useState<SpeechStatus>("idle");
  const [voices, setVoices] = useState<SpeechVoiceOption[]>([]);
  const [voiceId, setVoiceIdState] = useState<string | null>(null);
  const [rate, setRateState] = useState(initialRate);
  const [chunkIndex, setChunkIndex] = useState(0);

  const chunks = useMemo(() => splitIntoChunks(text), [text]);

  // Refs keep the utterance callbacks free of stale closures.
  const indexRef = useRef(0);
  const rateRef = useRef(initialRate);
  const voiceRef = useRef<SpeechSynthesisVoice | null>(null);
  const nativeVoicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const stoppedRef = useRef(true);
  const endRef = useRef(onEnd);
  endRef.current = onEnd;

  const tag = localeTag(lang);

  // Detect support and load voices after mount (never during render).
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    setSupported(true);

    const load = () => {
      const list = window.speechSynthesis.getVoices();
      nativeVoicesRef.current = list;
      setVoices(
        list.map((voice) => ({
          id: voice.voiceURI,
          name: voice.name,
          lang: voice.lang,
          isLocal: voice.localService,
        })),
      );
    };

    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", load);
  }, []);

  const matchingVoices = useMemo(
    () => voices.filter((voice) => voice.lang.toLowerCase().startsWith(tag)),
    [voices, tag],
  );

  // Prefer a voice for the reader's language; fall back to the engine default.
  useEffect(() => {
    if (voiceId) return;
    const preferred = matchingVoices.find((voice) => voice.isLocal) ?? matchingVoices[0];
    if (preferred) setVoiceIdState(preferred.id);
  }, [matchingVoices, voiceId]);

  useEffect(() => {
    voiceRef.current = nativeVoicesRef.current.find((voice) => voice.voiceURI === voiceId) ?? null;
  }, [voiceId, voices]);

  const speakFrom = useCallback(
    (index: number) => {
      if (!supported || chunks.length === 0) return;
      const safeIndex = Math.min(Math.max(0, index), chunks.length - 1);

      window.speechSynthesis.cancel();
      stoppedRef.current = false;
      indexRef.current = safeIndex;
      setChunkIndex(safeIndex);
      setStatus("playing");

      const speakNext = (position: number) => {
        if (stoppedRef.current) return;
        if (position >= chunks.length) {
          stoppedRef.current = true;
          setStatus("idle");
          setChunkIndex(0);
          indexRef.current = 0;
          endRef.current?.();
          return;
        }

        const utterance = new SpeechSynthesisUtterance(chunks[position]!);
        utterance.lang = voiceRef.current?.lang ?? `${tag}-${tag.toUpperCase()}`;
        if (voiceRef.current) utterance.voice = voiceRef.current;
        utterance.rate = rateRef.current;

        utterance.onend = () => {
          if (stoppedRef.current) return;
          indexRef.current = position + 1;
          setChunkIndex(position + 1);
          speakNext(position + 1);
        };
        utterance.onerror = () => {
          if (stoppedRef.current) return;
          stoppedRef.current = true;
          setStatus("idle");
        };

        window.speechSynthesis.speak(utterance);
      };

      speakNext(safeIndex);
    },
    [supported, chunks, tag],
  );

  /**
   * Chromium stops a long queue after roughly fifteen seconds unless the
   * engine is nudged. A pause/resume tick keeps the queue alive without
   * producing an audible gap.
   */
  useEffect(() => {
    if (!supported || status !== "playing") return;
    const timer = window.setInterval(() => {
      if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
        window.speechSynthesis.pause();
        window.speechSynthesis.resume();
      }
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [supported, status]);

  // Stop playback when the reader leaves the page or the text is replaced.
  useEffect(() => {
    return () => {
      stoppedRef.current = true;
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [text]);

  const play = useCallback(() => {
    if (status === "paused") {
      window.speechSynthesis.resume();
      setStatus("playing");
      return;
    }
    speakFrom(indexRef.current);
  }, [status, speakFrom]);

  const pause = useCallback(() => {
    if (!supported) return;
    window.speechSynthesis.pause();
    setStatus("paused");
  }, [supported]);

  const resume = useCallback(() => {
    if (!supported) return;
    window.speechSynthesis.resume();
    setStatus("playing");
  }, [supported]);

  const stop = useCallback(() => {
    stoppedRef.current = true;
    if (supported) window.speechSynthesis.cancel();
    indexRef.current = 0;
    setChunkIndex(0);
    setStatus("idle");
  }, [supported]);

  const next = useCallback(() => speakFrom(indexRef.current + 1), [speakFrom]);
  const previous = useCallback(() => speakFrom(indexRef.current - 1), [speakFrom]);

  const setRate = useCallback(
    (value: number) => {
      const clamped = Math.min(2, Math.max(0.5, value));
      rateRef.current = clamped;
      setRateState(clamped);
      // Rate cannot change mid-utterance: restart the current chunk.
      if (!stoppedRef.current) speakFrom(indexRef.current);
    },
    [speakFrom],
  );

  const setVoiceId = useCallback(
    (id: string) => {
      setVoiceIdState(id);
      voiceRef.current = nativeVoicesRef.current.find((voice) => voice.voiceURI === id) ?? null;
      if (!stoppedRef.current) speakFrom(indexRef.current);
    },
    [speakFrom],
  );

  return {
    supported,
    status,
    voices: matchingVoices.length > 0 ? matchingVoices : voices,
    voiceId,
    missingVoice: supported && voices.length > 0 && matchingVoices.length === 0,
    rate,
    chunkIndex,
    chunkCount: chunks.length,
    progress: chunks.length > 0 ? Math.min(1, chunkIndex / chunks.length) : 0,
    play,
    pause,
    resume,
    stop,
    next,
    previous,
    setRate,
    setVoiceId,
  };
}
