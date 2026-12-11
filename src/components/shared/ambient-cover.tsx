"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export interface AmbientCoverProps {
  coverUrl: string | null;
  /**
   * "page" fills the entire viewport and stays fixed while scrolling.
   * "section" stays inside its relatively positioned parent.
   */
  scope?: "page" | "section";
  intensity?: "soft" | "strong";
  /** Sample the cover and expose its palette as CSS custom properties. */
  tint?: boolean;
  className?: string;
}

interface Palette {
  hue: number;
  saturation: number;
  lightness: number;
  accentHue: number;
  accentSaturation: number;
}

/**
 * Cloudinary can blur on the server, which is far cheaper than blurring a
 * full-viewport raster in the browser. Other hosts fall back to a CSS blur.
 */
function ambientSource(url: string | null): { src: string; preBlurred: boolean } | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.hostname === "res.cloudinary.com" && url.includes("/upload/")) {
      return {
        src: url.replace("/upload/", "/upload/w_240,c_fill,e_blur:800,q_auto,f_auto/"),
        preBlurred: true,
      };
    }
  } catch {
    return { src: url, preBlurred: false };
  }
  return { src: url, preBlurred: false };
}

/** Small copy used only for pixel sampling, never for display. */
function sampleSource(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.hostname === "res.cloudinary.com" && url.includes("/upload/")) {
      return url.replace("/upload/", "/upload/w_32,h_32,c_fill,q_auto,f_auto/");
    }
  } catch {
    return url;
  }
  return url;
}

/**
 * Extracts a dominant hue and an accent hue from the cover.
 * Returns null when the host does not allow cross-origin pixel reads, in which
 * case the blurred image alone still provides the atmosphere.
 */
async function readPalette(url: string): Promise<Palette | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.referrerPolicy = "no-referrer";

    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 24;
        canvas.height = 24;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) return resolve(null);
        context.drawImage(image, 0, 0, 24, 24);
        const { data } = context.getImageData(0, 0, 24, 24);

        // 12 hue buckets weighted by saturation so grey pixels cannot win.
        const buckets = Array.from({ length: 12 }, () => ({ weight: 0, sat: 0, light: 0, n: 0 }));
        let lightSum = 0;
        let counted = 0;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i]! / 255;
          const g = data[i + 1]! / 255;
          const b = data[i + 2]! / 255;
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const delta = max - min;
          const light = (max + min) / 2;
          lightSum += light;
          counted += 1;
          if (delta < 0.06) continue;

          const sat = delta / (1 - Math.abs(2 * light - 1) || 1);
          let hue = 0;
          if (max === r) hue = ((g - b) / delta) % 6;
          else if (max === g) hue = (b - r) / delta + 2;
          else hue = (r - g) / delta + 4;
          hue = (hue * 60 + 360) % 360;

          const bucket = buckets[Math.floor(hue / 30) % 12]!;
          bucket.weight += sat;
          bucket.sat += sat;
          bucket.light += light;
          bucket.n += 1;
        }

        const ranked = buckets
          .map((bucket, index) => ({ ...bucket, hue: index * 30 + 15 }))
          .filter((bucket) => bucket.n > 0)
          .sort((a, b) => b.weight - a.weight);

        if (ranked.length === 0) return resolve(null);
        const dominant = ranked[0]!;
        const accent = ranked.find((bucket) => bucket.hue !== dominant.hue) ?? dominant;

        resolve({
          hue: Math.round(dominant.hue),
          saturation: Math.round(Math.min(70, (dominant.sat / dominant.n) * 100)),
          lightness: Math.round((lightSum / Math.max(1, counted)) * 100),
          accentHue: Math.round(accent.hue),
          accentSaturation: Math.round(Math.min(80, (accent.sat / accent.n) * 100)),
        });
      } catch {
        // Tainted canvas: the host blocks pixel reads.
        resolve(null);
      }
    };
    image.onerror = () => resolve(null);
    image.src = sampleSource(url);
  });
}

/**
 * Full-page ambient backdrop derived from the content cover.
 *
 * Layer order inside the fixed container:
 *   1. flat colour sampled from the cover (instant, before the image loads),
 *   2. the cover itself, scaled to the viewport and lightly blurred,
 *   3. a gentle scrim plus an edge vignette for legibility.
 *
 * The scrim is deliberately light so the cover remains visible through it.
 * Glass panels (`.glass-panel`, `.ink-card`) add their own frosted layer on
 * top, which is where readability actually comes from.
 */
export function AmbientCover({
  coverUrl,
  scope = "page",
  intensity = "strong",
  tint = true,
  className,
}: AmbientCoverProps) {
  const source = ambientSource(coverUrl);
  const [palette, setPalette] = useState<Palette | null>(null);

  useEffect(() => {
    if (!coverUrl || !tint) {
      setPalette(null);
      return;
    }
    let cancelled = false;
    void readPalette(coverUrl).then((result) => {
      if (!cancelled) setPalette(result);
    });
    return () => {
      cancelled = true;
    };
  }, [coverUrl, tint]);

  // Higher opacity so the cover art is clearly visible through the backdrop.
  const imageOpacity =
    intensity === "strong"
      ? "opacity-90 dark:opacity-80"
      : "opacity-70 dark:opacity-60";

  // Light scrim: just enough to soften the image, not to hide it.
  const scrim =
    intensity === "strong"
      ? "bg-background/25 dark:bg-background/45"
      : "bg-background/40 dark:bg-background/60";

  const tintStyle = palette
    ? ({
        "--ambient-h": String(palette.hue),
        "--ambient-s": `${palette.saturation}%`,
        "--ambient-l": `${palette.lightness}%`,
        "--ambient-accent-h": String(palette.accentHue),
        "--ambient-accent-s": `${palette.accentSaturation}%`,
        backgroundColor: `hsl(${palette.hue} ${palette.saturation}% ${
          palette.lightness > 55 ? 78 : 26
        }%)`,
      } as React.CSSProperties)
    : undefined;

  return (
    <div
      aria-hidden="true"
      data-ambient-backdrop={scope}
      style={tintStyle}
      className={cn(
        "pointer-events-none overflow-hidden",
        scope === "page" ? "fixed inset-0 z-0" : "absolute inset-0 z-0",
        className,
      )}
    >
      {source ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={source.src}
            alt=""
            decoding="async"
            fetchPriority="low"
            className={cn(
              "absolute inset-0 h-full w-full scale-110 object-cover saturate-[1.4]",
              source.preBlurred ? "blur-[6px]" : "blur-[48px]",
              imageOpacity,
            )}
          />
          <div className={cn("absolute inset-0", scrim)} />
          {/* Subtle vignette that preserves readability without hiding the art. */}
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_50%,hsl(var(--background)/0.4)_100%)]" />
        </>
      ) : (
        <>
          <div className="aurora absolute inset-0 opacity-50" />
          <div className="absolute inset-0 bg-background/55 dark:bg-background/70" />
        </>
      )}
    </div>
  );
}