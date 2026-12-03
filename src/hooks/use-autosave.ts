"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
  const initialized = useRef(false);
  const saving = useRef(false);
  const version = useRef<string | null>(updatedAt);
  const payload = useRef({ content, title });
  const savedHook = useRef(onSaved);

  payload.current = { content, title };
  savedHook.current = onSaved;

  useEffect(() => {
    version.current = updatedAt;
  }, [updatedAt]);

  useEffect(() => {
    initialized.current = false;
    setStatus("idle");
    setError(null);
    setLastSavedAt(null);
    setWordCount(null);
  }, [draftId]);

  const persist = useCallback(async () => {
    if (!draftId || saving.current) return;

    // BULLETPROOF FIX: Do not attempt to save if content is undefined or null
    if (!payload.current.content) return;

    saving.current = true;
    setStatus("saving");
    setError(null);

    try {
      // Ensure we always send a valid Tiptap document structure
      const safeContent = payload.current.content ?? {
        type: "doc",
        content: [{ type: "paragraph" }],
      };

      const result = await api.patch<AutosaveResponse>(
        `/documents/${draftId}`,
        {
          content: safeContent,
          title: payload.current.title,
          ...(version.current ? { expectedUpdatedAt: version.current } : {}),
        },
        { timeoutMs: 20_000 },
      );

      version.current = result.updatedAt;
      setWordCount(result.wordCount);
      setLastSavedAt(result.savedAt);
      setStatus("saved");
      savedHook.current?.(result);
    } catch (caught) {
      if (caught instanceof ApiClientError && caught.code === "CONFLICT") {
        setStatus("conflict");
        setError(caught.message);
      } else {
        setStatus("error");
        setError(caught instanceof ApiClientError ? caught.message : "Autosave failed");
      }
    } finally {
      saving.current = false;
    }
  }, [draftId]);

  useEffect(() => {
    if (!draftId || !enabled) return;

    if (!initialized.current) {
      initialized.current = true;
      return;
    }
    if (status === "conflict") return;

    setStatus("pending");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void persist(), delay);

    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [draftId, content, title, enabled, delay, persist, status]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const saveNow = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    await persist();
  }, [persist]);

  const acknowledge = useCallback((nextUpdatedAt: string) => {
    version.current = nextUpdatedAt;
    initialized.current = false;
    setStatus("idle");
    setError(null);
  }, []);

  return { status, wordCount, lastSavedAt, error, saveNow, acknowledge };
}
