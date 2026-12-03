"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import {
  BookOpen,
  ChevronLeft,
  DollarSign,
  Eye,
  FileText,
  Heart,
  MessageSquare,
  ShieldOff,
  Undo2,
  Users,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Skeleton,
  Textarea,
} from "@/components/ui";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ErrorState } from "@/components/shared/error-state";
import { useToast } from "@/hooks/use-toast";
import { formatCompact, formatCurrency, formatDate } from "@/lib/format";

interface AuthorDetail {
  id: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
  bio: string | null;
  status: string;
  roleKey: string;
  articleCount: number;
  bookCount: number;
  followerCount: number;
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  totalRevenueCents: number;
  totalPlatformFeesCents: number;
  joinedAt: string;
}

export default function AdminAuthorDetailPage() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [suspendOpen, setSuspendOpen] = useState(false);
  const [reinstateOpen, setReinstateOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin", "authors", id],
    queryFn: () =>
      api.get<{ author: AuthorDetail }>(`/admin/authors/${id}`).then((payload) => payload.author),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "authors"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
  };

  const onError = (error: unknown) =>
    toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined);

  const suspend = useMutation({
    mutationFn: () => api.post(`/admin/users/${id}/suspend`, { reason: reason.trim() }),
    onSuccess: () => {
      toast.success(t("suspended"));
      setSuspendOpen(false);
      setReason("");
      setReasonError(null);
      invalidate();
    },
    onError,
  });

  const reinstate = useMutation({
    mutationFn: () => api.post(`/admin/users/${id}/reinstate`, {}),
    onSuccess: () => {
      toast.success(t("reinstated"));
      setReinstateOpen(false);
      invalidate();
    },
    onError,
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-44 w-full" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-24 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (isError || !data) return <ErrorState onRetry={() => void refetch()} />;

  const stats = [
    { label: t("articleCount"), value: data.articleCount, icon: FileText, tone: "ink-text" },
    { label: t("bookCount"), value: data.bookCount, icon: BookOpen, tone: "teal-text" },
    {
      label: t("followerCount"),
      value: formatCompact(data.followerCount, locale),
      icon: Users,
      tone: "amber-text",
    },
    {
      label: tCommon("totalViews"),
      value: formatCompact(data.totalViews, locale),
      icon: Eye,
      tone: "ink-text",
    },
    {
      label: tCommon("totalLikes"),
      value: formatCompact(data.totalLikes, locale),
      icon: Heart,
      tone: "vermillion-text",
    },
    {
      label: tCommon("comments"),
      value: formatCompact(data.totalComments, locale),
      icon: MessageSquare,
      tone: "violet-text",
    },
  ];

  const statusVariant =
    data.status === "ACTIVE"
      ? "success"
      : data.status === "BANNED"
        ? "destructive"
        : data.status === "SUSPENDED"
          ? "warning"
          : "secondary";

  return (
    <div className="space-y-6">
      <Link
        href="/admin/authors"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t("authors")}
      </Link>

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="truncate text-2xl font-semibold tracking-tight">
            {data.name ?? data.username}
          </h1>
          <p className="text-sm text-muted-foreground">@{data.username}</p>
        </div>
        <div className="flex shrink-0 gap-2">
          {data.status === "ACTIVE" ? (
            <Button variant="destructive" onClick={() => setSuspendOpen(true)}>
              <ShieldOff className="me-2 h-4 w-4" aria-hidden="true" />
              {t("suspend")}
            </Button>
          ) : (
            <Button onClick={() => setReinstateOpen(true)}>
              <Undo2 className="me-2 h-4 w-4" aria-hidden="true" />
              {t("reinstate")}
            </Button>
          )}
        </div>
      </header>

      <Card className="ink-card grain overflow-hidden">
        <div className="h-1.5 bg-gradient-to-r from-[hsl(var(--ink))] via-[hsl(var(--amber))] to-[hsl(var(--teal))]" />
        <CardContent className="flex flex-wrap items-start gap-5 p-6">
          <Avatar
            src={data.avatarUrl}
            name={data.name ?? data.username}
            size="xl"
            className="ring-4 ring-card"
          />
          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap gap-2">
              <Badge variant={statusVariant}>{data.status}</Badge>
              <Badge variant="outline">{data.roleKey}</Badge>
              <Badge variant="secondary">
                {t("joined")} {formatDate(data.joinedAt, locale)}
              </Badge>
            </div>
            {data.bio ? (
              <p className="max-w-2xl text-pretty text-sm leading-7 text-muted-foreground">
                {data.bio}
              </p>
            ) : (
              <p className="text-sm italic text-muted-foreground">{t("noBio")}</p>
            )}
            <Link
              href={`/authors/${data.username}`}
              className="inline-flex h-9 items-center rounded-md border px-3.5 text-xs font-medium transition-colors hover:bg-accent"
            >
              {t("viewPublicProfile")}
            </Link>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Card key={stat.label}>
              <CardContent className="flex items-start justify-between gap-3 p-5">
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    {stat.label}
                  </p>
                  <p className="mt-1.5 text-2xl font-bold tabular-nums">{stat.value}</p>
                </div>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary">
                  <Icon className={`h-5 w-5 ${stat.tone}`} aria-hidden="true" />
                </span>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="border-[hsl(var(--teal)/0.4)]">
          <CardContent className="flex items-center justify-between gap-3 p-6">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[hsl(var(--teal)/0.14)]">
                <DollarSign className="teal-text h-5 w-5" aria-hidden="true" />
              </span>
              <span className="text-sm font-medium">{tCommon("totalRevenue")}</span>
            </div>
            <span className="teal-text text-xl font-bold tabular-nums">
              {formatCurrency(data.totalRevenueCents, "USD", locale)}
            </span>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between gap-3 p-6">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[hsl(var(--amber)/0.16)]">
                <DollarSign className="amber-text h-5 w-5" aria-hidden="true" />
              </span>
              <span className="text-sm font-medium">{t("platformFees")}</span>
            </div>
            <span className="text-xl font-bold tabular-nums">
              {formatCurrency(data.totalPlatformFeesCents, "USD", locale)}
            </span>
          </CardContent>
        </Card>
      </div>

      <Dialog open={suspendOpen} onOpenChange={setSuspendOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldOff className="h-4 w-4 text-destructive" aria-hidden="true" />
              {t("suspend")}
            </DialogTitle>
            <DialogDescription>
              {data.name ?? data.username} — {t("suspendWarning")}
            </DialogDescription>
          </DialogHeader>

          <Textarea
            label={t("suspendReason")}
            hint={t("suspendReasonHint")}
            rows={4}
            value={reason}
            error={reasonError ?? undefined}
            onChange={(event) => {
              setReason(event.target.value);
              if (reasonError) setReasonError(null);
            }}
            maxLength={500}
          />

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setSuspendOpen(false)}
              disabled={suspend.isPending}
            >
              {tCommon("cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (reason.trim().length < 3) {
                  setReasonError(t("suspendReasonRequired"));
                  return;
                }
                suspend.mutate();
              }}
              loading={suspend.isPending}
            >
              {t("suspend")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={reinstateOpen}
        onOpenChange={setReinstateOpen}
        title={t("reinstate")}
        description={t("reinstateWarning")}
        confirmLabel={t("reinstate")}
        onConfirm={async () => {
          await reinstate.mutateAsync();
        }}
      />
    </div>
  );
}
