"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Flag, ShieldCheck } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
// import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Textarea } from "@/components/ui";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../ui/dialog";
import { Textarea } from "../ui/textarea";

type ReportTarget = "ARTICLE" | "BOOK" | "CHAPTER" | "POST" | "COMMENT" | "USER" | "PRODUCT";

const REASONS = [
  "spam",
  "harassment",
  "hate",
  "sexual",
  "violence",
  "misinformation",
  "copyright",
  "impersonation",
  "other",
] as const;
type Reason = (typeof REASONS)[number];

export interface ReportDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  targetType: ReportTarget;
  targetId: string;
  targetLabel?: string;
  /** Render as a compact inline trigger instead of a controlled dialog. */
  triggerClassName?: string;
}

export function ReportDialog({
  open,
  onOpenChange,
  targetType,
  targetId,
  targetLabel,
  triggerClassName,
}: ReportDialogProps) {
  const t = useTranslations("report");
  const tCommon = useTranslations("common");
  //   const tErrors = useTranslations("errors");
  const toast = useToast();
  const { user } = useAuth();

  const [reason, setReason] = useState<Reason>("spam");
  const [details, setDetails] = useState("");
  const [sent, setSent] = useState(false);

  const submit = useMutation({
    mutationFn: () =>
      api.post("/reports", { targetType, targetId, reason, details: details.trim() || null }),
    onSuccess: () => {
      setSent(true);
      setDetails("");
    },
    onError: (error) =>
      toast.error(t("failed"), error instanceof ApiClientError ? error.message : undefined),
  });

  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) setTimeout(() => setSent(false), 250);
  };

  if (!user) {
    return (
      <button
        type="button"
        onClick={() => toast.info(t("loginRequired"))}
        className={cn(
          "inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground",
          triggerClassName,
        )}
      >
        <Flag className="h-3.5 w-3.5" aria-hidden="true" />
        {tCommon("report")}
      </button>
    );
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Flag className="vermillion-text h-4 w-4" aria-hidden="true" />
            {t("title")}
          </DialogTitle>
          <DialogDescription>{targetLabel ?? t("subtitle")}</DialogDescription>
        </DialogHeader>

        {sent ? (
          <div className="space-y-4 py-6 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[hsl(var(--teal)/0.16)]">
              <ShieldCheck className="teal-text h-6 w-6" aria-hidden="true" />
            </span>
            <p className="text-sm font-semibold">{t("receivedTitle")}</p>
            <p className="mx-auto max-w-xs text-xs leading-6 text-muted-foreground">
              {t("receivedBody")}
            </p>
            <Button variant="outline" size="sm" onClick={() => close(false)}>
              {tCommon("close")}
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <Select value={reason} onValueChange={(value) => setReason(value as Reason)}>
              <SelectTrigger label={t("reason")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {REASONS.map((value) => (
                  <SelectItem key={value} value={value}>
                    {t(`reasons.${value}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Textarea
              label={t("details")}
              hint={t("detailsHint")}
              rows={4}
              value={details}
              onChange={(event) => setDetails(event.target.value)}
              maxLength={2000}
            />

            {reason === "copyright" && (
              <p className="rounded-md bg-[hsl(var(--amber)/0.12)] px-3 py-2 text-xs text-[hsl(var(--amber))]">
                {t("copyrightHint")}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => close(false)} disabled={submit.isPending}>
                {tCommon("cancel")}
              </Button>
              <Button
                variant="destructive"
                onClick={() => submit.mutate()}
                loading={submit.isPending}
              >
                {t("submit")}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Self-contained trigger + dialog for cards and detail pages. */
export function ReportButton({
  targetType,
  targetId,
  targetLabel,
  className,
}: Omit<ReportDialogProps, "open" | "onOpenChange"> & { className?: string }) {
  const t = useTranslations("common");
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
          className,
        )}
      >
        <Flag className="h-3.5 w-3.5" aria-hidden="true" />
        {t("report")}
      </button>
      <ReportDialog
        open={open}
        onOpenChange={setOpen}
        targetType={targetType}
        targetId={targetId}
        targetLabel={targetLabel}
      />
    </>
  );
}
