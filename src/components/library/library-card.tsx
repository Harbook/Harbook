"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { BookOpen, Download, FileText, Loader2, CheckCircle2 } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import { Avatar, Badge, Button, Card, CardContent } from "@/components/ui";
import { useToast } from "@/hooks/use-toast";
import { formatRelativeTime } from "@/lib/format";

export interface LibraryItem {
  id: string;
  targetType: "ARTICLE" | "BOOK";
  targetId: string;
  title: string;
  slug: string;
  coverImageUrl: string | null;
  authorName: string;
  authorUsername: string;
  authorAvatarUrl: string | null;
  grantedAt: string;
  downloadable?: boolean;
  downloadFormats?: string[];
}

export interface LibraryCardProps {
  item: LibraryItem;
}

type DownloadState = "idle" | "queueing" | "queued" | "downloading" | "done" | "error";

export function LibraryCard({ item }: LibraryCardProps) {
  const t = useTranslations("library");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const toast = useToast();

  const [downloadState, setDownloadState] = useState<DownloadState>("idle");
  const [selectedFormat, setSelectedFormat] = useState("PDF");

  const Icon = item.targetType === "BOOK" ? BookOpen : FileText;
  const href = item.targetType === "BOOK" ? `/books/${item.slug}` : `/articles/${item.slug}`;

  const downloadMutation = useMutation({
    mutationFn: async () => {
      setDownloadState("queueing");
      const result = await api.post<{
        jobId: string;
        downloadUrl: string;
        filename: string;
      }>(`/library/${item.targetType}/${item.targetId}/download`, {
        format: selectedFormat,
        locale,
      });

      if (result.downloadUrl) {
        // File ready immediately (cached job).
        setDownloadState("downloading");
        window.location.assign(result.downloadUrl);
        setDownloadState("done");
        return;
      }

      // Job queued — poll until ready.
      setDownloadState("queued");

      // Poll every 2s for up to 60s.
      for (let i = 0; i < 30; i++) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        try {
          const status = await api.get<{
            status: string;
            fileUrl: string | null;
          }>(`/exports/${result.jobId}`);

          if (status.status === "COMPLETED" && status.fileUrl) {
            setDownloadState("downloading");
            window.location.assign(status.fileUrl);
            setDownloadState("done");
            return;
          }
          if (status.status === "FAILED") {
            throw new Error("Export failed");
          }
        } catch {
          // Keep polling on transient errors.
        }
      }

      throw new Error("Download timed out");
    },
    onError: (error) => {
      setDownloadState("error");
      toast.error(t("downloadFailed"), error instanceof ApiClientError ? error.message : undefined);
    },
  });

  const canDownload = item.downloadable && (item.downloadFormats?.length ?? 0) > 0;

  return (
    <Card className="ink-card ink-card-hover grain overflow-hidden">
      <div className="h-1.5 bg-gradient-to-r from-[hsl(var(--ink))] via-[hsl(var(--amber))] to-[hsl(var(--teal))]" />
      <CardContent className="space-y-4 p-5">
        {/* Cover + metadata */}
        <div className="flex gap-4">
          <Link href={href} className="shrink-0">
            {item.coverImageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={item.coverImageUrl}
                alt=""
                className="h-24 w-16 rounded-md object-cover shadow-md"
              />
            ) : (
              <div className="flex h-24 w-16 items-center justify-center rounded-md bg-secondary">
                <Icon className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
              </div>
            )}
          </Link>

          <div className="min-w-0 flex-1 space-y-1">
            <Badge
              variant={item.targetType === "BOOK" ? "default" : "secondary"}
              className="text-[10px]"
            >
              {item.targetType === "BOOK" ? tCommon("books") : tCommon("articles")}
            </Badge>
            <Link href={href}>
              <h3 className="truncate text-base font-semibold leading-snug hover:text-primary">
                {item.title}
              </h3>
            </Link>
            <Link href={`/authors/${item.authorUsername}`} className="flex items-center gap-2">
              <Avatar src={item.authorAvatarUrl} name={item.authorName} size="xs" />
              <span className="truncate text-xs text-muted-foreground">{item.authorName}</span>
            </Link>
            <p className="text-[11px] text-muted-foreground">
              {t("purchasedOn")} {formatRelativeTime(item.grantedAt, locale)}
            </p>
          </div>
        </div>

        {/* Download controls */}
        {canDownload && (
          <div className="flex flex-wrap items-center gap-2 border-t pt-3">
            {item.downloadFormats!.length > 1 && (
              <select
                value={selectedFormat}
                onChange={(e) => setSelectedFormat(e.target.value)}
                className="h-9 rounded-md border bg-background px-2 text-xs"
                disabled={downloadState !== "idle" && downloadState !== "error"}
              >
                {item.downloadFormats!.map((fmt) => (
                  <option key={fmt} value={fmt}>
                    {fmt}
                  </option>
                ))}
              </select>
            )}

            <Button
              size="sm"
              variant={downloadState === "done" ? "secondary" : "outline"}
              onClick={() => {
                if (downloadState === "done") {
                  setDownloadState("idle");
                } else {
                  downloadMutation.mutate();
                }
              }}
              disabled={
                downloadState === "queueing" ||
                downloadState === "queued" ||
                downloadState === "downloading"
              }
              className="gap-1.5"
            >
              {downloadState === "queueing" ||
              downloadState === "queued" ||
              downloadState === "downloading" ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  {downloadState === "queued" ? t("processing") : t("downloading")}
                </>
              ) : downloadState === "done" ? (
                <>
                  <CheckCircle2 className="teal-text h-3.5 w-3.5" aria-hidden="true" />
                  {t("downloaded")}
                </>
              ) : downloadState === "error" ? (
                t("retryDownload")
              ) : (
                <>
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("download")}
                </>
              )}
            </Button>

            <Link href={href}>
              <Button size="sm" variant="ghost" className="gap-1.5">
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                {t("readOnline")}
              </Button>
            </Link>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
