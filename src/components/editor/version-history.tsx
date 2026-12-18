"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { History, RotateCcw } from "lucide-react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Spinner,
} from "@/components/ui";
import { EmptyState } from "@/components/shared/empty-state";
import { useDraftVersions } from "@/hooks/use-editor";
import { formatDate, formatRelativeTime } from "@/lib/format";

export interface VersionHistoryProps {
  draftId: string;
  open: boolean;
  onOpenChange(open: boolean): void;
  onRestore(version: number): Promise<unknown>;
}

export function VersionHistory({ draftId, open, onOpenChange, onRestore }: VersionHistoryProps) {
  const t = useTranslations("editor");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const [restoring, setRestoring] = useState<number | null>(null);
  const versions = useDraftVersions(draftId, 1, 50);

  const restore = async (version: number) => {
    setRestoring(version);
    try {
      await onRestore(version);
    } finally {
      setRestoring(null);
    }
  };

  // SAFE MAPPING: Ensure items is always an array
  const items = versions.data?.items ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("versionHistory")}</DialogTitle>
          <DialogDescription>{t("snapshot")}</DialogDescription>
        </DialogHeader>

        {versions.isLoading ? (
          <div className="flex justify-center py-10">
            <Spinner size="lg" />
          </div>
        ) : versions.isError ? (
          <p className="py-6 text-center text-sm text-destructive">{tCommon("retry")}</p>
        ) : items.length === 0 ? (
          <EmptyState icon={History} title={t("noVersions")} />
        ) : (
          <ul className="max-h-[60dvh] space-y-2 overflow-y-auto pe-1">
            {items.map((version) => (
              <li
                key={version.id}
                className="flex items-center justify-between gap-3 rounded-lg border p-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-medium">
                    v{version.version}
                    {version.note && (
                      <span className="ms-2 font-normal text-muted-foreground">{version.note}</span>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatDate(version.createdAt, locale)} ·{" "}
                    {formatRelativeTime(version.createdAt, locale)} ·{" "}
                    {tCommon("words", { count: version.wordCount })}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  loading={restoring === version.version}
                  disabled={restoring !== null}
                  onClick={() => void restore(version.version)}
                >
                  <RotateCcw className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  {t("restore")}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
