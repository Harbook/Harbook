"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { ChevronLeft, Scale, ShieldAlert } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import { Avatar, Badge, Button, Card, CardContent, Textarea } from "@/components/ui";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/shared/error-state";
import { LoadingState } from "@/components/shared/loading-state";
import { useToast } from "@/hooks/use-toast";
import { formatDate } from "@/lib/format";

interface DmcaCase {
  id: string;
  claimantName: string;
  claimantEmail: string;
  claimantPhone: string | null;
  originalWorkUrl: string;
  targetType: string;
  targetId: string;
  description: string;
  signature: string;
  goodFaith: boolean;
  accurate: boolean;
  status: string;
  adminNotes: string | null;
  resolvedAt: string | null;
  createdAt: string;
  handledBy: { id: string; username: string; name: string | null } | null;
}

interface DmcaTarget {
  id: string;
  title?: string;
  body?: string;
  contentText?: string;
  status?: string;
  author?: {
    id: string;
    username: string;
    name: string | null;
    avatarUrl: string | null;
    email: string;
  };
}

export default function AdminDmcaDetailPage() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations("admin");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [notes, setNotes] = useState("");

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin", "dmca", id],
    queryFn: () => api.get<{ case: DmcaCase; target: DmcaTarget | null }>(`/admin/dmca/${id}`),
  });

  const resolve = useMutation({
    mutationFn: (status: "RESOLVED" | "REJECTED" | "COUNTER_NOTICE") =>
      api.patch(`/admin/dmca/${id}`, {
        status,
        adminNotes: notes.trim() || undefined,
        takeDown: status === "RESOLVED",
      }),
    onSuccess: () => {
      toast.success(t("caseResolved"));
      void queryClient.invalidateQueries({ queryKey: ["admin", "dmca"] });
      setNotes("");
    },
    onError: (error) =>
      toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined),
  });

  if (isLoading) return <LoadingState />;
  if (isError || !data) return <ErrorState onRetry={() => void refetch()} />;

  const dmcaCase = data.case;
  const target = data.target;

  const statusVariant =
    dmcaCase.status === "RECEIVED"
      ? "warning"
      : dmcaCase.status === "UNDER_REVIEW"
        ? "secondary"
        : dmcaCase.status === "RESOLVED"
          ? "success"
          : dmcaCase.status === "REJECTED"
            ? "destructive"
            : "default";

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6">
      <Link
        href="/admin/dmca"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t("dmca")}
      </Link>

      <PageHeader title={t("dmcaCase")} description={dmcaCase.claimantName} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-5">
          <Card className="border-[hsl(var(--vermillion)/0.4)]">
            <CardContent className="space-y-4 p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[hsl(var(--vermillion)/0.12)]">
                    <Scale className="vermillion-text h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="font-semibold">{t("dmcaClaim")}</p>
                    <p className="text-xs text-muted-foreground">
                      {dmcaCase.claimantEmail}
                      {dmcaCase.claimantPhone ? ` · ${dmcaCase.claimantPhone}` : ""}
                    </p>
                  </div>
                </div>
                <Badge
                  variant={
                    statusVariant as "success" | "warning" | "destructive" | "secondary" | "default"
                  }
                >
                  {dmcaCase.status}
                </Badge>
              </div>

              <div className="space-y-3 rounded-lg border bg-muted/30 p-4 text-sm leading-7">
                <p>{dmcaCase.description}</p>
                <a
                  href={dmcaCase.originalWorkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block truncate text-primary hover:underline"
                >
                  {dmcaCase.originalWorkUrl}
                </a>
              </div>

              <div className="flex flex-wrap gap-2 text-xs">
                <Badge variant={dmcaCase.goodFaith ? "success" : "destructive"}>
                  {dmcaCase.goodFaith ? t("dmcaGoodFaith") : t("dmcaNoGoodFaith")}
                </Badge>
                <Badge variant={dmcaCase.accurate ? "success" : "destructive"}>
                  {dmcaCase.accurate ? t("dmcaAccurate") : t("dmcaInaccurate")}
                </Badge>
                <Badge variant="outline">
                  {t("dmcaSignature")}: {dmcaCase.signature}
                </Badge>
              </div>

              <p className="text-xs text-muted-foreground">
                {formatDate(dmcaCase.createdAt, locale)}
              </p>
            </CardContent>
          </Card>

          {target && (
            <Card>
              <CardContent className="space-y-3 p-6">
                <h3 className="text-sm font-semibold">{t("reportedContent")}</h3>
                {target.author && (
                  <div className="flex items-center gap-3 rounded-lg border bg-muted/30 p-4">
                    <Avatar
                      src={target.author.avatarUrl}
                      name={target.author.name ?? target.author.username}
                      size="md"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">
                        {target.author.name ?? target.author.username}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {target.author.email}
                      </p>
                    </div>
                  </div>
                )}
                {target.title && <p className="font-medium">{target.title}</p>}
                {(target.body ?? target.contentText) && (
                  <p className="line-clamp-4 text-sm text-muted-foreground">
                    {target.body ?? target.contentText}
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          {(dmcaCase.status === "RECEIVED" || dmcaCase.status === "UNDER_REVIEW") && (
            <Card>
              <CardContent className="space-y-3 p-6">
                <h3 className="text-sm font-semibold">{t("resolution")}</h3>
                <Textarea
                  label={t("adminNotes")}
                  rows={3}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder={t("resolutionPlaceholder")}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="destructive"
                    onClick={() => resolve.mutate("RESOLVED")}
                    loading={resolve.isPending}
                  >
                    <ShieldAlert className="me-1.5 h-4 w-4" aria-hidden="true" />
                    {t("takedown")}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => resolve.mutate("REJECTED")}
                    loading={resolve.isPending}
                  >
                    {t("reject")}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => resolve.mutate("COUNTER_NOTICE")}
                    loading={resolve.isPending}
                  >
                    {t("counterNotice")}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {dmcaCase.adminNotes && (
            <Card className="border-[hsl(var(--teal)/0.4)]">
              <CardContent className="space-y-2 p-6">
                <h3 className="text-sm font-semibold">{t("adminNotes")}</h3>
                <p className="text-sm leading-7 text-muted-foreground">{dmcaCase.adminNotes}</p>
              </CardContent>
            </Card>
          )}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <Card>
            <CardContent className="space-y-3 p-5 text-xs text-muted-foreground">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
                {t("legalDisclaimer")}
              </h3>
              <p>{t("legalDisclaimerBody")}</p>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
