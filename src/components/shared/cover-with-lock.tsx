import { BookOpen, FileText, Lock, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";

type CoverSize = "sm" | "md" | "lg";

export interface CoverWithLockProps {
  coverUrl: string | null;
  title: string;
  type: "ARTICLE" | "BOOK";
  /** true → amber padlock badge, false → teal verified badge. */
  locked: boolean;
  size?: CoverSize;
  className?: string;
}

const WIDTH: Record<CoverSize, string> = {
  sm: "w-16",
  md: "w-24",
  lg: "w-32",
};

const BADGE: Record<CoverSize, string> = {
  sm: "h-5 w-5",
  md: "h-6 w-6",
  lg: "h-8 w-8",
};

const BADGE_ICON: Record<CoverSize, string> = {
  sm: "h-2.5 w-2.5",
  md: "h-3 w-3",
  lg: "h-4 w-4",
};

const FALLBACK_ICON: Record<CoverSize, string> = {
  sm: "h-5 w-5",
  md: "h-7 w-7",
  lg: "h-9 w-9",
};

/**
 * Content cover with an access badge, mirroring AvatarWithShield.
 * Books render in portrait (2:3), articles in landscape (16:9).
 * A locked cover is dimmed so the padlock reads as "not yours yet".
 */
export function CoverWithLock({
  coverUrl,
  title,
  type,
  locked,
  size = "md",
  className,
}: CoverWithLockProps) {
  const Icon = type === "BOOK" ? BookOpen : FileText;
  const BadgeIcon = locked ? Lock : ShieldCheck;

  return (
    <div className={cn("relative inline-block shrink-0", WIDTH[size], className)}>
      <div
        className={cn(
          "relative overflow-hidden rounded-lg border border-white/15 bg-secondary shadow-lg",
          type === "BOOK" ? "aspect-[2/3]" : "aspect-[16/9]",
        )}
      >
        {coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={coverUrl}
            alt=""
            loading="lazy"
            className={cn(
              "h-full w-full object-cover transition-all",
              locked && "brightness-[0.7] saturate-[0.85]",
            )}
          />
        ) : (
          <div className="aurora flex h-full w-full items-center justify-center p-2">
            <Icon className={cn("ink-text", FALLBACK_ICON[size])} aria-hidden="true" />
          </div>
        )}

        {/* Spine hint so a book still reads as a book at thumbnail size. */}
        {type === "BOOK" && (
          <span
            className="absolute inset-y-0 start-0 w-1.5 bg-gradient-to-b from-[hsl(var(--ink)/0.6)] to-[hsl(var(--scrim)/0.4)]"
            aria-hidden="true"
          />
        )}
      </div>

      <span
        title={title}
        className={cn(
          "absolute -bottom-2 -end-2 flex items-center justify-center rounded-full shadow-md ring-2 ring-background",
          BADGE[size],
          locked
            ? "bg-[hsl(var(--amber))] text-[hsl(var(--warning-foreground))]"
            : "bg-[hsl(var(--teal))] text-white",
        )}
      >
        <BadgeIcon className={BADGE_ICON[size]} aria-hidden="true" />
      </span>
    </div>
  );
}
