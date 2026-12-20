"use client";

import { useSearchParams } from "next/navigation";
import { usePathname, useRouter } from "@/i18n/navigation";
import { useCallback } from "react";

/**
 * Opens/closes the MediaViewer by writing `?media=<index>` to the URL.
 *
 * An optional `scopeId` disambiguates multiple viewers on the same page:
 * when provided, the hook only treats `?media=...` as "open for me" if
 * `?mediaOf=<scopeId>` matches.
 *
 * Browser back closes the viewer; sharing the URL opens it directly.
 */
export function useMediaViewerParam(scopeId?: string) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const rawMedia = searchParams.get("media");
  const rawScope = searchParams.get("mediaOf");
  const parsedIndex =
    rawMedia !== null && /^\d+$/.test(rawMedia) ? Number(rawMedia) : null;

  const open =
    parsedIndex !== null && (scopeId === undefined || rawScope === scopeId);

  const openAt = useCallback(
    (idx: number) => {
      const next = new URLSearchParams(searchParams.toString());
      next.set("media", String(idx));
      if (scopeId !== undefined) next.set("mediaOf", scopeId);
      router.push(`${pathname}?${next.toString()}`, { scroll: false });
    },
    [pathname, router, searchParams, scopeId],
  );

  const close = useCallback(() => {
    const next = new URLSearchParams(searchParams.toString());
    next.delete("media");
    next.delete("mediaOf");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [pathname, router, searchParams]);

  return { open, index: parsedIndex, openAt, close };
}