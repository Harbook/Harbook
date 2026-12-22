"use client";

import { useTranslations } from "next-intl";
import {
  CheckCircle2,
  Clock,
  FileEdit,
  ListChecks,
  RotateCcw,
  Star,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { ApplicationStatusValue } from "@/config/collaboration";

interface StatusStyle {
  icon: LucideIcon;
  variant: "default" | "secondary" | "outline" | "success" | "warning" | "destructive";
  rail: string;
  glow: string;
}

export const APPLICATION_STATUS_STYLES: Record<ApplicationStatusValue, StatusStyle> = {
  DRAFT: {
    icon: FileEdit,
    variant: "secondary",
    rail: "bg-muted-foreground/40",
    glow: "from-[hsl(var(--ink)/0.35)]",
  },
  SUBMITTED: {
    icon: Clock,
    variant: "outline",
    rail: "bg-[hsl(var(--ink))]",
    glow: "from-[hsl(var(--ink)/0.6)]",
  },
  UNDER_REVIEW: {
    icon: ListChecks,
    variant: "outline",
    rail: "bg-[hsl(var(--teal))]",
    glow: "from-[hsl(var(--teal)/0.6)]",
  },
  SHORTLISTED: {
    icon: Star,
    variant: "warning",
    rail: "bg-[hsl(var(--amber))]",
    glow: "from-[hsl(var(--amber)/0.7)]",
  },
  CHANGES_REQUESTED: {
    icon: RotateCcw,
    variant: "warning",
    rail: "bg-[hsl(var(--amber))]",
    glow: "from-[hsl(var(--amber)/0.7)]",
  },
  ACCEPTED: {
    icon: CheckCircle2,
    variant: "success",
    rail: "bg-[hsl(var(--teal))]",
    glow: "from-[hsl(var(--teal)/0.8)]",
  },
  REJECTED: {
    icon: XCircle,
    variant: "destructive",
    rail: "bg-destructive",
    glow: "from-destructive/60",
  },
  WITHDRAWN: {
    icon: XCircle,
    variant: "secondary",
    rail: "bg-muted-foreground/40",
    glow: "from-[hsl(var(--ink)/0.25)]",
  },
  EXPIRED: {
    icon: Clock,
    variant: "secondary",
    rail: "bg-muted-foreground/40",
    glow: "from-[hsl(var(--ink)/0.25)]",
  },
};

export function ApplicationStatusBadge({
  status,
  className,
}: {
  status: ApplicationStatusValue;
  className?: string;
}) {
  const t = useTranslations("collaboration.applications.status");
  const style = APPLICATION_STATUS_STYLES[status];
  const Icon = style.icon;
  return (
    <Badge variant={style.variant} className={cn("gap-1 text-[10px]", className)}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {t(status)}
    </Badge>
  );
}

/** Vertical audit rail — one dot per recorded event. */
export function ApplicationTimeline({
  items,
}: {
  items: Array<{ id: string; type: string; createdAt: string; actorName?: string | null }>;
}) {
  const t = useTranslations("collaboration.applications.events");
  if (items.length === 0) return null;

  return (
    <ol className="relative space-y-4 ps-5">
      <span className="absolute inset-y-1 start-[5px] w-px bg-border" aria-hidden="true" />
      {items.map((item) => (
        <li key={item.id} className="relative">
          <span
            className="absolute -start-5 top-1 h-2.5 w-2.5 rounded-full bg-[hsl(var(--teal))] ring-4 ring-card"
            aria-hidden="true"
          />
          <p className="text-xs font-medium">{t(item.type, { defaultMessage: item.type })}</p>
          <p className="text-[11px] text-muted-foreground">
            {new Date(item.createdAt).toLocaleString()}
            {item.actorName && ` · ${item.actorName}`}
          </p>
        </li>
      ))}
    </ol>
  );
}
