import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface SettingsRowProps {
  label: string;
  description?: string;
  control: ReactNode;
  className?: string;
}

export function SettingsRow({ label, description, control, className }: SettingsRowProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-lg border bg-card/40 p-4 sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <div className="min-w-0 space-y-1">
        <p className="text-sm font-medium leading-none">{label}</p>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      <div className="shrink-0 sm:min-w-[220px]">{control}</div>
    </div>
  );
}
