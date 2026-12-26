"use client";

import { useTranslations } from "next-intl";
import { ArrowRightLeft, MessageSquare, Minus, Plus, SquarePen } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { BlockChange, DocumentDiff } from "@/hooks/use-collaboration-merge";

const OP_STYLES: Record<string, string> = {
  added: "border-s-4 border-s-[hsl(var(--teal))] bg-[hsl(var(--teal)/0.07)]",
  removed: "border-s-4 border-s-destructive bg-destructive/5",
  modified: "border-s-4 border-s-[hsl(var(--amber))] bg-[hsl(var(--amber)/0.07)]",
  moved: "border-s-4 border-s-[hsl(var(--violet))] bg-[hsl(var(--violet)/0.07)]",
  unchanged: "border-s-4 border-s-transparent",
};

export interface DiffViewProps {
  diff: DocumentDiff;
  titleChange: { before: string; after: string } | null;
  showUnchanged?: boolean;
  /** Review thread counts per block key (M3b). */
  commentCounts?: Record<string, number>;
  /** Opens the composer scoped to one block. */
  onComment?(blockKey: string): void;
}

export function DiffView({
  diff,
  titleChange,
  showUnchanged = false,
  commentCounts,
  onComment,
}: DiffViewProps) {
  const t = useTranslations("collaboration.diff");
  const changes = diff.changes.filter((change) => showUnchanged || change.op !== "unchanged");

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <Badge variant="success" className="gap-1">
          <Plus className="h-3 w-3" aria-hidden="true" />
          {diff.stats.added}
        </Badge>
        <Badge variant="destructive" className="gap-1">
          <Minus className="h-3 w-3" aria-hidden="true" />
          {diff.stats.removed}
        </Badge>
        <Badge variant="warning" className="gap-1">
          <SquarePen className="h-3 w-3" aria-hidden="true" />
          {diff.stats.modified}
        </Badge>
        <Badge variant="secondary" className="gap-1">
          <ArrowRightLeft className="h-3 w-3" aria-hidden="true" />
          {diff.stats.moved}
        </Badge>
      </div>

      {titleChange && (
        <div className="rounded-lg border border-s-4 border-s-[hsl(var(--amber))] p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {t("title")}
          </p>
          <p className="mt-1 text-sm text-destructive line-through">{titleChange.before}</p>
          <p className="teal-text text-sm font-medium">{titleChange.after}</p>
        </div>
      )}

      {changes.length === 0 ? (
        <p className="rounded-lg border bg-muted/30 p-4 text-center text-sm text-muted-foreground">
          {t("noChanges")}
        </p>
      ) : (
        <ul className="space-y-2">
          {changes.map((change, index) => (
            <DiffRow
              key={`${change.blockKey}-${index}`}
              change={change}
              commentCount={commentCounts?.[change.blockKey] ?? 0}
              onComment={onComment}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function DiffRow({
  change,
  commentCount,
  onComment,
}: {
  change: BlockChange;
  commentCount: number;
  onComment?(blockKey: string): void;
}) {
  const t = useTranslations("collaboration.diff");
  return (
    <li className={cn("rounded-lg border p-3", OP_STYLES[change.op])}>
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <Badge variant="outline" className="text-[10px]">
          {t(`op.${change.op}`)}
        </Badge>
        <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
          {change.after?.type ?? change.before?.type}
        </span>
        {commentCount > 0 && (
          <Badge variant="secondary" className="gap-1 text-[10px] tabular-nums">
            <MessageSquare className="h-3 w-3" aria-hidden="true" />
            {commentCount}
          </Badge>
        )}
        {onComment && (
          <Button
            size="sm"
            variant="ghost"
            className="ms-auto h-7 gap-1 text-[11px]"
            onClick={() => onComment(change.blockKey)}
          >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
            {t("comment")}
          </Button>
        )}
      </div>
      {change.before && change.op !== "added" && (
        <p
          className={cn(
            "whitespace-pre-wrap break-words text-sm leading-7",
            change.op === "removed" ? "text-destructive line-through" : "text-muted-foreground",
          )}
        >
          {change.before.text || "—"}
        </p>
      )}
      {change.after && change.op !== "removed" && change.op !== "unchanged" && (
        <p className="whitespace-pre-wrap break-words text-sm font-medium leading-7">
          {change.after.text || "—"}
        </p>
      )}
      {change.op === "unchanged" && (
        <p className="whitespace-pre-wrap break-words text-sm leading-7 text-muted-foreground">
          {change.before?.text || "—"}
        </p>
      )}
    </li>
  );
}
