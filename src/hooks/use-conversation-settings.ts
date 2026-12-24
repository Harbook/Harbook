"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * CHANGE (conversation-info): per-conversation client preferences — wallpaper
 * and message sounds — persisted in localStorage (zero migrations). A module
 * -level listener bus keeps every consumer (thread + info panel) in sync the
 * instant a setting changes, including across tabs via the storage event.
 */

export interface Wallpaper {
  id: string;
  label: string;
  className: string;
}

export const WALLPAPERS: Wallpaper[] = [
  { id: "default", label: "Default", className: "bg-gradient-to-b from-muted/20 to-background" },
  {
    id: "aurora",
    label: "Aurora",
    className: "bg-gradient-to-br from-indigo-500/15 via-background to-fuchsia-500/15",
  },
  {
    id: "sunset",
    label: "Sunset",
    className: "bg-gradient-to-br from-amber-500/15 via-background to-rose-500/15",
  },
  {
    id: "ocean",
    label: "Ocean",
    className: "bg-gradient-to-br from-sky-500/15 via-background to-cyan-500/15",
  },
  {
    id: "forest",
    label: "Forest",
    className: "bg-gradient-to-br from-emerald-500/15 via-background to-teal-500/15",
  },
  {
    id: "rose",
    label: "Rose",
    className: "bg-gradient-to-br from-pink-500/15 via-background to-rose-500/10",
  },
  {
    id: "midnight",
    label: "Midnight",
    className: "bg-gradient-to-b from-slate-900/30 to-background",
  },
  { id: "mono", label: "Mono", className: "bg-muted/30" },
];

interface ConvSettings {
  wallpaper: string;
  sounds: boolean;
}

const DEFAULTS: ConvSettings = { wallpaper: "default", sounds: true };
const key = (id: string) => `hb:conv:${id}`;
const listeners = new Set<() => void>();

function read(id: string): ConvSettings {
  if (typeof window === "undefined") return DEFAULTS;
  try {
    const raw = localStorage.getItem(key(id));
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<ConvSettings>;
    return {
      wallpaper: WALLPAPERS.some((w) => w.id === parsed.wallpaper) ? parsed.wallpaper! : "default",
      sounds: typeof parsed.sounds === "boolean" ? parsed.sounds : true,
    };
  } catch {
    return DEFAULTS;
  }
}

function write(id: string, next: ConvSettings): void {
  try {
    localStorage.setItem(key(id), JSON.stringify(next));
  } catch {
    /* storage unavailable — state still updates in-memory */
  }
  listeners.forEach((cb) => cb());
}

export function useConversationSettings(conversationId: string) {
  const [settings, setSettings] = useState<ConvSettings>(DEFAULTS);

  useEffect(() => {
    setSettings(read(conversationId));
    const sync = () => setSettings(read(conversationId));
    listeners.add(sync);
    window.addEventListener("storage", sync);
    return () => {
      listeners.delete(sync);
      window.removeEventListener("storage", sync);
    };
  }, [conversationId]);

  const setWallpaper = useCallback(
    (wallpaper: string) => write(conversationId, { ...read(conversationId), wallpaper }),
    [conversationId],
  );
  const setSoundsEnabled = useCallback(
    (sounds: boolean) => write(conversationId, { ...read(conversationId), sounds }),
    [conversationId],
  );

  const wallpaper = WALLPAPERS.find((w) => w.id === settings.wallpaper) ?? WALLPAPERS[0]!;

  return {
    wallpaper,
    wallpaperId: settings.wallpaper,
    setWallpaper,
    soundsEnabled: settings.sounds,
    setSoundsEnabled,
  };
}
