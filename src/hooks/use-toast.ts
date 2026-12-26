"use client";

import { useMemo } from "react";
import { useToastContext } from "@/components/providers/toast-provider";
import type { ToastOptions } from "@/components/ui/toast";

/**
 * const { toast, success, error } = useToast();
 * success("Saved", "Your draft is up to date");
 */
export function useToast() {
  const ctx = useToastContext();

  return useMemo(
    () => ({
      ...ctx,
      success: (title: string, description?: string) =>
        ctx.toast({ title, description, variant: "success" }),
      error: (title: string, description?: string) =>
        ctx.toast({ title, description, variant: "error" }),
      warning: (title: string, description?: string) =>
        ctx.toast({ title, description, variant: "warning" }),
      info: (title: string, description?: string) =>
        ctx.toast({ title, description, variant: "default" }),
    }),
    [ctx],
  );
}

export type { ToastOptions };
