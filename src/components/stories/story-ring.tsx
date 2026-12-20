"use client";

import { cn } from "@/lib/utils";

interface StoryRingProps {
  avatarUrl: string | null;
  name: string;
  size?: "sm" | "md" | "lg" | "xl";
  hasUnviewed?: boolean;
  isOwn?: boolean;
  onClick?(): void;
  className?: string;
}

const sizeMap = {
  sm: "h-12 w-12",
  md: "h-16 w-16",
  lg: "h-20 w-20",
  xl: "h-24 w-24",
} as const;

const ringWidthMap = {
  sm: "p-[2px]",
  md: "p-[2.5px]",
  lg: "p-[3px]",
  xl: "p-[3.5px]",
} as const;

const plusSizeMap = {
  sm: "h-4 w-4",
  md: "h-5 w-5",
  lg: "h-6 w-6",
  xl: "h-7 w-7",
} as const;

/**
 * Circular avatar with a gradient ring indicating story availability.
 * - Animated gradient ring = unseen stories available
 * - Solid grey ring = all stories viewed
 * - Dashed ring with + badge = own profile, no story yet (add story CTA)
 */
export function StoryRing({
  avatarUrl,
  name,
  size = "md",
  hasUnviewed = false,
  isOwn = false,
  onClick,
  className,
}: StoryRingProps) {
  const initials = name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const ringClass = hasUnviewed
    ? "bg-gradient-to-tr from-[hsl(var(--amber))] via-[hsl(var(--vermillion))] to-[hsl(var(--teal))] animate-[spin_3s_linear_infinite]"
    : isOwn
      ? "border-2 border-dashed border-muted-foreground/40 bg-transparent p-0"
      : "bg-muted p-0";

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "relative shrink-0 rounded-full transition-transform",
        "hover:scale-105 active:scale-95",
        ringWidthMap[size],
        ringClass,
        className,
      )}
    >
      {/* Inner avatar container */}
      <span
        className={cn(
          "flex items-center justify-center overflow-hidden rounded-full bg-card",
          sizeMap[size],
          hasUnviewed ? "ring-2 ring-card" : "",
        )}
      >
        {avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={avatarUrl}
            alt={name}
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <span className="text-xs font-bold text-muted-foreground">{initials}</span>
        )}
      </span>

      {/* Add story badge for own profile when no story exists */}
      {isOwn && !hasUnviewed && (
        <span
          className={cn(
            "absolute bottom-0 end-0 flex items-center justify-center rounded-full",
            "bg-[hsl(var(--teal))] ring-2 ring-card",
            plusSizeMap[size],
          )}
        >
          <span className="text-xs font-bold text-white">+</span>
        </span>
      )}

      {/* Viewed indicator for own stories */}
      {isOwn && hasUnviewed && (
        <span
          className={cn(
            "absolute bottom-0 end-0 flex items-center justify-center rounded-full",
            "bg-card ring-2 ring-card",
            plusSizeMap[size],
          )}
        >
          <span className="text-[8px] font-bold text-muted-foreground">✓</span>
        </span>
      )}
    </button>
  );
}