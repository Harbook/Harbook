"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AUTOSAVE_DEBOUNCE_MS } from "@/config/constants";
import { ApiClientError, api } from "@/lib/api-client";

export type AutosaveStatus = "idle" | "pending" | "saving" | "saved" | "error" | "conflict";

export interface AutosaveResponse {
  draftId: string;
  wordCount: number;
  savedAt: string;
  updatedAt: string;
  snapshotVersion: number | null;
}

export interface UseAutosaveOptions {
  draftId: string | null;
  content: unknown;
  title: string;
  updatedAt: string | null;
  enabled?: boolean;
  delay?: number;
  onSaved?(result: AutosaveResponse): void;
}

export interface UseAutosaveResult {
  status: AutosaveStatus;
  wordCount: number | null;
  lastSavedAt: string | null;
  error: string | null;
  saveNow(): Promise<void>;
  acknowledge(updatedAt: string): void;
}

/**
 * Stable fingerprint of the editable payload.
 * Returns null when there is no document to persist, so callers never send an
 * invalid body (the server schema requires `content`).
 */
function signatureOf(content: unknown, title: string | null | undefined): string | null {
  if (content == null || typeof content !== "object") return null;
  return JSON.stringify({ c: content, t: (title ?? "").trim() });
}

/**
 * Debounced, conflict-aware autosave.
 *
 * Design rules enforced here:
 * - The scheduling effect must not depend on `status`, otherwise every status
 *   transition re-arms the timer and the hook saves in an endless loop.
 * - Every early return in `persist` must settle the status, otherwise the UI
 *   stays stuck on "saving" forever.
 * - A save is only sent when the payload actually changed.
 * - Concurrent calls wait for the in-flight request instead of being dropped.
 */
export function useAutosave(options: UseAutosaveOptions): UseAutosaveResult {
  const {
    draftId,
    content,
    title,
    updatedAt,
    enabled = true,
    delay = AUTOSAVE_DEBOUNCE_MS,
    onSaved,
  } = options;

  const [status, setStatus] = useState<AutosaveStatus>("idle");
  const [wordCount, setWordCount] = useState<number | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef<Promise<void> | null>(null);
  const version = useRef<string | null>(updatedAt);
  const payload = useRef<{ content: unknown; title: string }>({ content, title });
  const savedHook = useRef(onSaved);
  const lastSaved = useRef<string | null>(null);
  const seeded = useRef<string | null>(null);
  const conflicted = useRef(false);

  // Keep the latest values reachable from the debounced callback without
  // re-creating it on every keystroke.
  payload.current = { content, title };
  savedHook.current = onSaved;

  const signature = useMemo(() => signatureOf(content, title), [content, title]);

  const clearTimer = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  // Reset all state when switching to another draft.
  useEffect(() => {
    clearTimer();
    seeded.current = null;
    lastSaved.current = null;
    conflicted.current = false;
    version.current = null;
    setStatus("idle");
    setError(null);
    setLastSavedAt(null);
    setWordCount(null);
  }, [draftId, clearTimer]);

  // Track the concurrency token owned by the parent hook.
  useEffect(() => {
    version.current = updatedAt;
  }, [updatedAt]);

  // Treat the document loaded from the server as already saved, so opening a
  // draft never triggers a write.
  useEffect(() => {
    if (!draftId || signature == null) return;
    if (seeded.current === draftId) return;
    seeded.current = draftId;
    lastSaved.current = signature;
    version.current = updatedAt;
  }, [draftId, signature, updatedAt]);

  const persist = useCallback(async (): Promise<void> => {
    if (!draftId) return;

    // Wait for a previous request instead of silently skipping this one.
    if (inFlight.current) {
      try {
        await inFlight.current;
      } catch {
        // The previous attempt already reported its own error.
      }
    }

    if (conflicted.current) return;

    const current = payload.current;
    const sig = signatureOf(current.content, current.title);

    if (sig == null) {
      setStatus((previous) => (previous === "pending" ? "idle" : previous));
      return;
    }

    if (sig === lastSaved.current) {
      setStatus((previous) => (previous === "pending" ? "saved" : previous));
      return;
    }

    const task = (async () => {
      setStatus("saving");
      setError(null);
      try {
        // The server rejects an empty title (min length 1), so omit it instead
        // of sending an empty string.
        const trimmedTitle = (current.title || "").trim();

        const result = await api.patch<AutosaveResponse>(
          `/documents/${draftId}`,
          {
            content: current.content,
            ...(trimmedTitle ? { title: trimmedTitle } : {}),
            ...(version.current ? { expectedUpdatedAt: version.current } : {}),
          },
          { timeoutMs: 20_000 },
        );

        version.current = result.updatedAt;
        lastSaved.current = sig;
        setWordCount(result.wordCount);
        setLastSavedAt(result.savedAt);

        // If the user typed while the request was in flight, stay pending.
        const latest = signatureOf(payload.current.content, payload.current.title);
        setStatus(latest === sig ? "saved" : "pending");

        savedHook.current?.(result);
      } catch (caught) {
        if (caught instanceof ApiClientError && caught.code === "CONFLICT") {
          conflicted.current = true;
          setStatus("conflict");
          setError(caught.message);
        } else {
          setStatus("error");
          setError(caught instanceof ApiClientError ? caught.message : "Autosave failed");
        }
      }
    })();

    inFlight.current = task;
    try {
      await task;
    } finally {
      inFlight.current = null;
    }
  }, [draftId]);

  // Scheduling effect. `status` is intentionally absent from the dependency
  // list: including it makes the effect re-run on every transition it causes.
  useEffect(() => {
    if (!draftId || !enabled) return;
    if (signature == null) return;
    if (conflicted.current) return;
    if (signature === lastSaved.current) return;

    setStatus("pending");
    clearTimer();
    timer.current = setTimeout(() => {
      void persist();
    }, delay);

    return clearTimer;
  }, [draftId, enabled, delay, signature, persist, clearTimer]);

  useEffect(() => clearTimer, [clearTimer]);

  const saveNow = useCallback(async () => {
    clearTimer();
    await persist();
  }, [persist, clearTimer]);

  /**
   * Accept a newer `updatedAt` produced by another write path (metadata save,
   * version restore, explicit reload) so the next autosave does not conflict.
   * Pending edits are preserved: the timer is not cancelled here.
   */
  const acknowledge = useCallback((nextUpdatedAt: string) => {
    version.current = nextUpdatedAt;
    conflicted.current = false;
    setError(null);
    const sig = signatureOf(payload.current.content, payload.current.title);
    if (sig != null && sig === lastSaved.current) setStatus("idle");
  }, []);

  return { status, wordCount, lastSavedAt, error, saveNow, acknowledge };
}
