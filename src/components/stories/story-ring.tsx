"use client";

import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";

interface StoryRingProps {
  avatarUrl: string | null;
  name: string;
  size?: "sm" | "md" | "lg" | "xl";
  hasUnviewed?: boolean;
  isOwn?: boolean;
  /** CHANGE (story-studio): does the user have ANY active story? */
  hasStories?: boolean;
  onClick?(): void;
  /** CHANGE (story-studio): the always-visible add action. The bug: the old
   *  ring swapped the "+" CTA for a viewer-only button after the first story,
   *  so users could never add a second one from the tray. Now the avatar
   *  opens the viewer and a SIBLING plus-button (not nested — valid HTML)
   *  always opens the composer. */
  onAdd?(): void;
  className?: string;
}

const sizeMap = { sm: "h-12 w-12", md: "h-16 w-16", lg: "h-20 w-20", xl: "h-24 w-24" } as const;
const ringWidthMap = { sm: "p-[2px]", md: "p-[2.5px]", lg: "p-[3px]", xl: "p-[3.5px]" } as const;
const plusSizeMap = { sm: "h-4 w-4", md: "h-5 w-5", lg: "h-6 w-6", xl: "h-7 w-7" } as const;

export function StoryRing({
  avatarUrl,
  name,
  size = "md",
  hasUnviewed = false,
  isOwn = false,
  hasStories,
  onClick,
  onAdd,
  className,
}: StoryRingProps) {
  const initials = name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const owns = hasStories ?? hasUnviewed;

  const ringClass = hasUnviewed
    ? "bg-gradient-to-tr from-[hsl(var(--amber))] via-[hsl(var(--vermillion))] to-[hsl(var(--teal))] animate-[spin_3s_linear_infinite]"
    : isOwn && !owns
      ? "border-2 border-dashed border-muted-foreground/40 bg-transparent p-0"
      : "bg-muted p-0";

  return (
    <div className={cn("relative shrink-0", className)}>
      <button
        type="button"
        onClick={onClick}
        aria-label={name}
        className={cn(
          "relative block rounded-full transition-transform hover:scale-105 active:scale-95",
          ringWidthMap[size],
          ringClass,
        )}
      >
        <span
          className={cn(
            "flex items-center justify-center overflow-hidden rounded-full bg-card",
            sizeMap[size],
            hasUnviewed ? "ring-2 ring-card" : "",
          )}
        >
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatarUrl} alt={name} className="h-full w-full object-cover" loading="lazy" />
          ) : (
            <span className="text-xs font-bold text-muted-foreground">{initials}</span>
          )}
        </span>
      </button>

      {/* CHANGE (story-studio): permanent add badge for the owner — visible
          with AND without active stories. Sibling of the avatar button so we
          never nest interactive elements. */}
      {isOwn && onAdd && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onAdd();
          }}
          aria-label="Add story"
          className={cn(
            "absolute bottom-0 end-0 z-10 flex items-center justify-center rounded-full",
            "bg-[hsl(var(--teal))] text-white ring-2 ring-card transition-transform hover:scale-110 active:scale-95",
            plusSizeMap[size],
          )}
        >
          <Plus className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
