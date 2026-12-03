"use client";

import { MoreHorizontal } from "lucide-react";
import { Button } from "../ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown";

export interface AdminAction {
  key: string;
  label: string;
  icon?: React.ReactNode;
  variant?: "default" | "destructive";
  disabled?: boolean;
  onClick(): void;
}

export interface AdminActionMenuProps {
  actions: AdminAction[];
  /** Optional separator label that renders a divider + header. */
  secondaryLabel?: string;
  secondaryActions?: AdminAction[];
  ariaLabel?: string;
}

/**
 * Reusable admin row-menu. Used in every admin table (users, reports,
 * publications, transactions) to keep the action UX consistent.
 */
export function AdminActionMenu({
  actions,
  secondaryLabel,
  secondaryActions,
  ariaLabel = "Actions",
}: AdminActionMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={ariaLabel}>
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {actions.map((action) => (
          <DropdownMenuItem
            key={action.key}
            disabled={action.disabled}
            className={action.variant === "destructive" ? "text-destructive" : ""}
            onClick={action.onClick}
          >
            {action.icon && <span className="me-2">{action.icon}</span>}
            {action.label}
          </DropdownMenuItem>
        ))}
        {secondaryLabel && secondaryActions && secondaryActions.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {secondaryLabel}
            </div>
            {secondaryActions.map((action) => (
              <DropdownMenuItem
                key={action.key}
                disabled={action.disabled}
                className={action.variant === "destructive" ? "text-destructive" : ""}
                onClick={action.onClick}
              >
                {action.icon && <span className="me-2">{action.icon}</span>}
                {action.label}
              </DropdownMenuItem>
            ))}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
