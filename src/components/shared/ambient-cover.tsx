import { cn } from "@/lib/utils";

export interface AmbientCoverProps {
  coverUrl: string | null;
  className?: string;
  /** "soft" for reading pages, "strong" for landing headers. */
  intensity?: "soft" | "strong";
}

/**
 * Downsizes a remote cover before it is used as a blurred backdrop.
 *
 * A full-resolution image behind an 80px blur costs bandwidth and paint time
 * for detail nobody can see. Cloudinary URLs accept an inline transformation;
 * any other host falls back to the original.
 */
function ambientSource(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.hostname === "res.cloudinary.com" && url.includes("/upload/")) {
      return url.replace("/upload/", "/upload/w_80,c_limit,q_auto,f_auto/");
    }
  } catch {
    return url;
  }
  return url;
}

/**
 * Ambient page backdrop derived from the content cover.
 *
 * The cover is scaled up, heavily blurred and dimmed, then covered by a scrim
 * that fades to the page background. Every article and book therefore gets its
 * own colour atmosphere without any colour extraction or extra request.
 *
 * The parent must be `relative isolate` so this layer sits behind the content.
 */
export function AmbientCover({ coverUrl, className, intensity = "soft" }: AmbientCoverProps) {
  const source = ambientSource(coverUrl);
  const opacity =
    intensity === "strong" ? "opacity-30 dark:opacity-25" : "opacity-[0.18] dark:opacity-[0.14]";

  return (
    <div
      aria-hidden="true"
      className={cn("pointer-events-none absolute inset-0 -z-10 overflow-hidden", className)}
    >
      {source ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={source}
            alt=""
            loading="lazy"
            decoding="async"
            className={cn(
              "absolute inset-0 h-full w-full scale-150 object-cover blur-3xl saturate-150",
              opacity,
            )}
          />
          <div className="absolute inset-0 bg-gradient-to-b from-background/60 via-background/85 to-background" />
        </>
      ) : (
        <>
          <div className="aurora absolute inset-0 opacity-40" />
          <div className="absolute inset-0 bg-gradient-to-b from-background/50 to-background" />
        </>
      )}
    </div>
  );
}
