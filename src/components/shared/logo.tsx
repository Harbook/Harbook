"use client";

import Image from "next/image";
import { useBranding } from "../providers/branding-provider";
import { cn } from "@/lib/utils";

export interface LogoProps {
  className?: string;
  showText?: boolean;
}

export function Logo({ className, showText = false }: LogoProps) {
  const { branding } = useBranding();

  const lightSrc = branding.logoLightUrl || branding.logoUrl;
  const darkSrc = branding.logoDarkUrl || branding.logoUrl;
  const alt = branding.appName || "Logo";

   // Fall back to the text wordmark when no logo image is configured, so the
  // Image component never receives an empty src.
  if (!lightSrc && !darkSrc) {
    return showText ? (
      <span className={cn("text-lg font-bold tracking-tight", className)}>
        {branding.appName}
      </span>
    ) : null;
  }

  return (
    <span
      className={cn(
        "inline-flex w-fit shrink-0 items-center gap-2",
        className,
      )}
    >
      {lightSrc && (
        <Image
          src={lightSrc}
          alt={alt}
          width={48}
          height={48}
          className="block h-12 w-auto max-w-none shrink-0 object-contain dark:hidden"
          priority
        />
      )}

      {darkSrc && (
        <Image
          src={darkSrc}
          alt={alt}
          width={48}
          height={48}
          className="hidden h-12 w-auto max-w-none shrink-0 object-contain dark:block"
          priority
        />
      )}

      {showText && (
        <span className="whitespace-nowrap text-lg font-bold tracking-tight">
          {branding.appName}
        </span>
      )}
    </span>
  );
}