"use client";

import * as AvatarPrimitive from "@radix-ui/react-avatar";
import { User } from "lucide-react";
import { cn, getInitials } from "@/lib/utils";

export interface AvatarProps {
  src?: string | null;
  alt?: string;
  name?: string | null;
  fallback?: string | null;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
}

const sizeClasses = {
  xs: "h-5 w-5 text-[10px]",
  sm: "h-8 w-8 text-xs",
  md: "h-10 w-10 text-sm",
  lg: "h-14 w-14 text-base",
  xl: "h-20 w-20 text-xl",
} as const;

/**
 * Displays a user avatar with an image or initials fallback.
 * Supports both `name` and `fallback` for backward compatibility.
 */
export function Avatar({
  src,
  alt,
  name,
  fallback,
  size = "md",
  className,
}: AvatarProps) {
  const displayName = fallback ?? name;
  const initials = displayName ? getInitials(displayName) : "";

  return (
    <AvatarPrimitive.Root
      className={cn(
        "relative flex shrink-0 overflow-hidden rounded-full bg-muted",
        sizeClasses[size],
        className,
      )}
    >
      {src && (
        <AvatarPrimitive.Image
          src={src}
          alt={alt ?? displayName ?? "Avatar"}
          className="aspect-square h-full w-full object-cover"
        />
      )}

      <AvatarPrimitive.Fallback className="flex h-full w-full items-center justify-center font-medium text-muted-foreground">
        {initials || (
          <User className="h-1/2 w-1/2" aria-hidden="true" />
        )}
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
}