"use client";

import { useLocale, useTranslations } from "next-intl";
import { BookOpen, Check, ExternalLink, FileText, Share2 } from "lucide-react";
import { Link } from "@/i18n/navigation";
// import { Badge, Button, Card, CardContent } from "@/components/ui";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatCompact, formatCurrency, formatDate } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";

export interface PublicationSuccessData {
  id: string;
  type: "ARTICLE" | "BOOK";
  title: string;
  slug: string;
  coverImageUrl: string | null;
  wordCount: number;
  publishedAt: string;
  access: string;
  priceCents: number;
  currencyCode: string;
  authorUsername: string;
}

export function PublishSuccessCard({ publication }: { publication: PublicationSuccessData }) {
  const t = useTranslations("dashboard.publishSuccess");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const toast = useToast();

  const publicUrl =
    publication.type === "ARTICLE"
      ? `/articles/${publication.slug}`
      : `/books/${publication.slug}`;

  const Icon = publication.type === "BOOK" ? BookOpen : FileText;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${publicUrl}`);
      toast.success(t("linkCopied"));
    } catch {
      toast.error(t("copyFailed"));
    }
  };

  const accessLabel =
    publication.access === "FREE"
      ? tCommon("free")
      : publication.access === "PAID"
        ? formatCurrency(publication.priceCents, publication.currencyCode, locale)
        : tCommon("subscribersOnly");

  return (
    <Card className="ink-card grain overflow-hidden">
      <div className="h-1.5 bg-gradient-to-r from-[hsl(var(--teal))] via-[hsl(var(--ink))] to-[hsl(var(--amber))]" />
      <CardContent className="space-y-5 p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[hsl(var(--teal)/0.14)]">
            <Check className="h-6 w-6 teal-text" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wider teal-text">
              {t("published")}
            </p>
            <h2 className="mt-1 line-clamp-2 text-xl font-bold tracking-tight">
              {publication.title}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {formatDate(publication.publishedAt, locale)} · {formatCompact(publication.wordCount, locale)} {t("words")}
            </p>
          </div>
          <Badge variant="success">{accessLabel}</Badge>
        </div>

        {publication.coverImageUrl && (
          <div className="overflow-hidden rounded-lg">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={publication.coverImageUrl}
              alt=""
              className="h-48 w-full object-cover"
            />
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Link href={publicUrl}>
            <Button size="sm" className="gap-1.5">
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              {t("viewLive")}
            </Button>
          </Link>
          <Button size="sm" variant="outline" onClick={() => void copyLink()} className="gap-1.5">
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
            {t("copyLink")}
          </Button>
          <Link href="/dashboard">
            <Button size="sm" variant="ghost" className="gap-1.5">
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {t("backToDashboard")}
            </Button>
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}