import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export interface SettingsSectionProps {
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  destructive?: boolean;
  className?: string;
}

export function SettingsSection({
  title,
  description,
  children,
  footer,
  destructive = false,
  className,
}: SettingsSectionProps) {
  return (
    <Card className={cn(destructive && "border-destructive/40", className)}>
      <CardHeader>
        <CardTitle className={cn("text-lg", destructive && "text-destructive")}>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
      {footer && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t px-6 py-4">
          {footer}
        </div>
      )}
    </Card>
  );
}
