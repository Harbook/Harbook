"use client";

import { useEffect, useState } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * CHANGE (messaging-ui): shared messenger UI state. The sidebar collapse flag
 * lives here (not in the shell) because BOTH the shell (sidebar width) and the
 * thread header (re-open toggle) consume it — no prop drilling through pages.
 * Persisted so the user's layout choice survives reloads.
 */
interface MessengerUIState {
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
}

export const useMessengerUI = create<MessengerUIState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      toggleSidebar: () =>
        set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
    }),
    { name: "hb-messenger-ui" },
  ),
);

/** Hydration-safe read: SSR and first client render agree on "expanded". */
export function useSidebarCollapsed(): boolean {
  const collapsed = useMessengerUI((s) => s.sidebarCollapsed);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  return hydrated ? collapsed : false;
}