"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import {
  BookOpen,
  Download,
  FileText,
  FileType2,
  Loader2,
  Printer,
  RefreshCw,
  RotateCcw,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { api } from "@/lib/api-client";
// import {
//   Badge,
//   Button,
//   Dialog,
//   DialogContent,
//   DialogDescription,
//   DialogHeader,
//   DialogTitle,
//   Switch,
// } from "@/components/ui";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import {
  useExport,
  type ExportFormat,
  type ExportOptions,
  type ExportSource,
} from "@/hooks/use-export";
import { useToast } from "@/hooks/use-toast";
import { printPdf } from "@/lib/pdf";
import { FORMAT_NOTES } from "@/lib/epub";
import { formatBytes, formatRelativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../ui/dialog";
import { Badge } from "../ui/badge";
import { Switch } from "../ui/switch";

export interface ExportDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  sourceType: ExportSource;
  sourceId: string;
  title: string;
  complexScript?: boolean;
}

interface Capabilities {
  pdf: {
    configured: boolean;
    reachable: boolean;
    engine: string | null;
    version: string | null;
    latencyMs: number | null;
  };
}

const DEFAULTS: ExportOptions = {
  pageSize: "A5",
  marginMm: 20,
  fontSizePt: 11,
  lineHeight: 1.65,
  fontFamily: "serif",
  includeToc: true,
  chapterBreaks: true,
  hyphenate: true,
};

const FORMATS: Array<{ key: ExportFormat; icon: typeof FileText }> = [
  { key: "PDF", icon: FileText },
  { key: "EPUB", icon: BookOpen },
  { key: "DOCX", icon: FileType2 },
];

function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  suffix,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange(value: number): void;
}) {
  return (
    <label className="block space-y-1">
      <span className="flex items-baseline justify-between text-[11px]">
        <span className="font-medium text-muted-foreground">{label}</span>
        <span className="font-semibold tabular-nums">
          {value}
          {suffix}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="cover-slider h-1.5 w-full cursor-pointer appearance-none rounded-full bg-muted"
      />
    </label>
  );
}

export function ExportDialog({
  open,
  onOpenChange,
  sourceType,
  sourceId,
  title,
  complexScript = false,
}: ExportDialogProps) {
  const t = useTranslations("export");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const toast = useToast();

  const [format, setFormat] = useState<ExportFormat>("PDF");
  const [options, setOptions] = useState<ExportOptions>(DEFAULTS);

  const capabilities = useQuery({
    queryKey: ["export", "capabilities"],
    queryFn: () =>
      api
        .get<{ capabilities: Capabilities }>("/exports/capabilities")
        .then((data) => data.capabilities),
    enabled: open,
    staleTime: 60_000,
    retry: false,
  });

  const {
    job,
    history,
    historyLoading,
    start,
    starting,
    startError,
    retry,
    retrying,
    remove,
    download,
    downloading,
    busy,
  } = useExport(sourceType, sourceId, title);

  const pdfReady = capabilities.data?.pdf.reachable ?? false;
  const pdfBlocked = format === "PDF" && complexScript && capabilities.isSuccess && !pdfReady;

  useEffect(() => {
    if (complexScript && capabilities.isSuccess && !pdfReady) setFormat("EPUB");
  }, [complexScript, capabilities.isSuccess, pdfReady]);

  const generate = async (force = false) => {
    try {
      const result = await start({ format, options, force, async: sourceType === "BOOK" });
      if (result.job.status === "COMPLETED") toast.success(t("ready"));
      else if (result.job.status === "FAILED")
        toast.error(t("failed"), result.job.error ?? undefined);
      else toast.info(t("queued"));
    } catch (error) {
      toast.error(t("failed"), error instanceof Error ? error.message : undefined);
    }
  };

  const doDownload = async () => {
    if (!job) return;
    try {
      await download(job);
      toast.success(t("downloaded"));
    } catch (error) {
      toast.error(tErrors("generic"), error instanceof Error ? error.message : undefined);
    }
  };

  const doPrint = async () => {
    const url = job?.downloadUrl ?? job?.fileUrl;
    if (!url) return;
    try {
      await printPdf(url);
    } catch (error) {
      toast.error(t("printFailed"), error instanceof Error ? error.message : undefined);
    }
  };

  const set = <K extends keyof ExportOptions>(key: K, value: ExportOptions[K]) =>
    setOptions((previous) => ({ ...previous, [key]: value }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{title}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_290px]">
          <div className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-3">
              {FORMATS.map((item) => {
                const Icon = item.icon;
                const active = format === item.key;
                const notes = FORMAT_NOTES[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setFormat(item.key)}
                    className={cn(
                      "space-y-1.5 rounded-xl border p-3 text-start transition-all",
                      active
                        ? "border-[hsl(var(--ink)/0.55)] bg-[hsl(var(--ink)/0.08)] shadow-sm"
                        : "hover:bg-accent",
                    )}
                    aria-pressed={active}
                  >
                    <span className="flex items-center gap-2">
                      <Icon
                        className={cn("h-4 w-4", active ? "ink-text" : "text-muted-foreground")}
                        aria-hidden="true"
                      />
                      <span className="text-sm font-semibold">{item.key}</span>
                      {notes.reflowable && (
                        <Badge variant="secondary" className="text-[9px]">
                          {t("reflowable")}
                        </Badge>
                      )}
                    </span>
                    <span className="block text-[10px] leading-4 text-muted-foreground">
                      {notes.devices}
                    </span>
                  </button>
                );
              })}
            </div>

            {capabilities.isSuccess && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-[11px]">
                <span
                  className={cn(
                    "h-2 w-2 rounded-full",
                    pdfReady ? "bg-[hsl(var(--teal))]" : "bg-[hsl(var(--amber))]",
                  )}
                  aria-hidden="true"
                />
                <span className="font-medium">
                  {pdfReady ? t("engineOnline") : t("engineOffline")}
                </span>
                {capabilities.data.pdf.version && (
                  <Badge variant="outline" className="text-[9px]">
                    {capabilities.data.pdf.engine} {capabilities.data.pdf.version}
                  </Badge>
                )}
                {capabilities.data.pdf.latencyMs !== null && (
                  <span className="ms-auto tabular-nums text-muted-foreground">
                    {capabilities.data.pdf.latencyMs} ms
                  </span>
                )}
              </div>
            )}

            {pdfBlocked && (
              <div className="flex items-start gap-2 rounded-lg bg-[hsl(var(--amber)/0.12)] p-3 text-xs text-[hsl(var(--amber))]">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t("complexScriptWarning")}</span>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <Button
                className="flex-1"
                onClick={() => void generate(false)}
                loading={starting || busy}
                disabled={pdfBlocked}
              >
                {busy ? <Loader2 className="me-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                {busy ? t("working") : t("generate")}
              </Button>
              <Button
                variant="outline"
                onClick={() => void generate(true)}
                disabled={pdfBlocked || busy}
                aria-label={t("regenerate")}
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                variant="outline"
                onClick={() => setOptions(DEFAULTS)}
                disabled={busy}
                aria-label={t("reset")}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>

            {startError && (
              <p
                role="alert"
                className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                {startError}
              </p>
            )}

            {job && (
              <div className="space-y-3 rounded-xl border bg-muted/30 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{job.format}</span>
                  <Badge
                    variant={
                      job.status === "COMPLETED"
                        ? "success"
                        : job.status === "FAILED"
                          ? "destructive"
                          : "warning"
                    }
                  >
                    {t(`status.${job.status}`)}
                  </Badge>
                </div>

                {(job.status === "QUEUED" || job.status === "PROCESSING") && (
                  <div className="space-y-1.5">
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <div className="h-full w-1/3 animate-[marquee_1.6s_linear_infinite] rounded-full bg-gradient-to-r from-[hsl(var(--ink))] via-[hsl(var(--amber))] to-[hsl(var(--teal))]" />
                    </div>
                    <p className="text-[11px] text-muted-foreground">{t("polling")}</p>
                  </div>
                )}

                {job.status === "FAILED" && (
                  <div className="space-y-2">
                    <p className="text-xs text-destructive">{job.error ?? t("failed")}</p>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void retry(job.id)}
                      loading={retrying}
                    >
                      <RefreshCw className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      {tCommon("retry")}
                    </Button>
                  </div>
                )}

                {job.status === "COMPLETED" && (
                  <div className="space-y-2">
                    <p className="text-[11px] tabular-nums text-muted-foreground">
                      {job.fileSizeBytes ? formatBytes(job.fileSizeBytes) : "—"}
                      {job.completedAt ? ` · ${formatRelativeTime(job.completedAt)}` : ""}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        className="flex-1"
                        onClick={() => void doDownload()}
                        loading={downloading}
                      >
                        <Download className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                        {tCommon("download")}
                      </Button>
                      {job.format === "PDF" && (
                        <Button size="sm" variant="outline" onClick={() => void doPrint()}>
                          <Printer className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                          {t("print")}
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t("recentExports")}
              </p>
              {historyLoading ? (
                <p className="text-xs text-muted-foreground">{tCommon("loading")}</p>
              ) : history.length === 0 ? (
                <p className="text-xs text-muted-foreground">{t("noExports")}</p>
              ) : (
                <ul className="max-h-40 space-y-1.5 overflow-y-auto pe-1">
                  {history.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Badge variant="outline" className="text-[9px]">
                          {item.format}
                        </Badge>
                        <span className="truncate text-muted-foreground">
                          {formatRelativeTime(item.createdAt)}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1">
                        {item.status === "COMPLETED" && (
                          <button
                            type="button"
                            onClick={() =>
                              void download(item).catch(() => toast.error(t("failed")))
                            }
                            className="rounded p-1 text-primary hover:bg-accent"
                            aria-label={tCommon("download")}
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void remove(item.id)}
                          className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-destructive"
                          aria-label={tCommon("delete")}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="space-y-3 rounded-xl border bg-muted/30 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t("typesetting")}
            </p>

            <Select
              value={options.pageSize}
              onValueChange={(value) => set("pageSize", value as ExportOptions["pageSize"])}
            >
              <SelectTrigger label={t("pageSize")} className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["A4", "A5", "LETTER", "LEGAL", "B5"] as const).map((size) => (
                  <SelectItem key={size} value={size}>
                    {size}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={options.fontFamily}
              onValueChange={(value) => set("fontFamily", value as ExportOptions["fontFamily"])}
            >
              <SelectTrigger label={t("typeface")} className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="serif">{t("fonts.serif")}</SelectItem>
                <SelectItem value="sans">{t("fonts.sans")}</SelectItem>
                <SelectItem value="mono">{t("fonts.mono")}</SelectItem>
              </SelectContent>
            </Select>

            <Slider
              label={t("margin")}
              value={options.marginMm}
              min={0}
              max={60}
              suffix=" mm"
              onChange={(value) => set("marginMm", value)}
            />
            <Slider
              label={t("fontSize")}
              value={options.fontSizePt}
              min={7}
              max={18}
              step={0.5}
              suffix=" pt"
              onChange={(value) => set("fontSizePt", value)}
            />
            <Slider
              label={t("lineHeight")}
              value={options.lineHeight}
              min={1}
              max={2.4}
              step={0.05}
              onChange={(value) => set("lineHeight", value)}
            />

            <div className="space-y-2 border-t pt-3">
              <Switch
                label={t("toc")}
                checked={options.includeToc}
                onCheckedChange={(value) => set("includeToc", value)}
              />
              <Switch
                label={t("chapterBreaks")}
                checked={options.chapterBreaks}
                onCheckedChange={(value) => set("chapterBreaks", value)}
              />
              <Switch
                label={t("hyphenate")}
                checked={options.hyphenate}
                onCheckedChange={(value) => set("hyphenate", value)}
              />
            </div>

            <div className="rounded-lg border bg-background/60 p-3">
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t("preview")}
              </p>
              <p
                className={cn(
                  "text-foreground",
                  options.fontFamily === "serif" && "font-serif",
                  options.fontFamily === "sans" && "font-sans",
                  options.fontFamily === "mono" && "font-mono",
                )}
                style={{
                  fontSize: `${options.fontSizePt}px`,
                  lineHeight: options.lineHeight,
                  hyphens: options.hyphenate ? "auto" : "manual",
                }}
              >
                {title}
              </p>
              <p className="mt-1 text-[10px] tabular-nums text-muted-foreground">
                {options.pageSize} · {options.marginMm}mm · {options.fontSizePt}pt /{" "}
                {options.lineHeight}
              </p>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
