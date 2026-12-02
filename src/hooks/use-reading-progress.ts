"use client";

import { useCallback, useEffect, useRef } from "react";
import { api } from "@/lib/api-client";
import { useAuth } from "@/hooks/use-auth";

export interface UseReadingProgressOptions {
  bookId: string;
  chapterId: string | null;
  totalChapters: number;
  currentChapterIndex: number;
  /** Seconds between flushes (default 30). */
  heartbeatMs?: number;
  /** Flush only after this % change (default 2). */
  percentDelta?: number;
}

/**
 * Tracks how long the reader stays on each chapter and flushes progress
 * to the server on a heartbeat, on tab close, and on chapter navigation.
 */
export function useReadingProgress({
  bookId,
  chapterId,
  totalChapters,
  currentChapterIndex,
  heartbeatMs = 30_000,
  percentDelta = 2,
}: UseReadingProgressOptions) {
  const { user } = useAuth();
  const secondsRef = useRef(0);
  const lastPercentRef = useRef(0);
  const lastFlushRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const flush = useCallback(
    async (force = false) => {
      if (!user) return;
      if (!force && secondsRef.current < 3) return;

      const percent = totalChapters > 0
        ? Math.round(((currentChapterIndex + 1) / totalChapters) * 100)
        : 0;

      if (!force && Math.abs(percent - lastPercentRef.current) < percentDelta) {
        return;
      }

      lastPercentRef.current = percent;
      lastFlushRef.current = Date.now();

      try {
        await api.post("/reading-progress", {
          bookId,
          chapterId,
          percentComplete: percent,
          secondsSpent: secondsRef.current,
        });
      } catch {
        // Best-effort — never block the reader.
      }
    },
    [user, bookId, chapterId, currentChapterIndex, totalChapters, percentDelta],
  );

  useEffect(() => {
    if (!user) return;

    secondsRef.current = 0;
    const started = Date.now();

    timerRef.current = setInterval(() => {
      secondsRef.current = Math.round((Date.now() - started) / 1000);
      void flush();
    }, heartbeatMs);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      void flush(true);
    };
  }, [user, bookId, chapterId, currentChapterIndex, flush, heartbeatMs]);

  useEffect(() => {
    if (!user) return;

    const onVisibility = () => {
      if (document.visibilityState === "hidden") void flush(true);
    };
    const onBeforeUnload = () => {
      void flush(true);
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [user, flush]);

  return { flush };
}