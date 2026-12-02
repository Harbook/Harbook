
"use client";

import { useBranding } from "../providers/branding-provider";
import { cn } from "@/lib/utils";

export interface LogoProps {
  className?: string;
  showText?: boolean;
}

export function Logo({ className, showText = false }: LogoProps) {
  const { branding } = useBranding();

  return (
    <span
      className={cn(
        "inline-flex w-fit shrink-0 items-center gap-2",
        className,
      )}
    >
      <img
        src={branding.logoLightUrl || branding.logoUrl}
        alt={branding.appName}
        className="block h-12 w-auto max-w-none shrink-0 object-contain dark:hidden"
      />

      <img
        src={branding.logoDarkUrl || branding.logoUrl}
        alt={branding.appName}
        className="hidden h-12 w-auto max-w-none shrink-0 object-contain dark:block"
      />

      {showText && (
        <span className="whitespace-nowrap text-lg font-bold tracking-tight">
          {branding.appName}
        </span>
      )}
    </span>
  );
}