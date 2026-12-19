"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { BookOpen, Download, FileText, Rocket, Search, Send } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
// import {
//   Badge,
//   Button,
//   Card,
//   CardContent,
//   Input,
//   Pagination,
//   Table,
//   TableBody,
//   TableCell,
//   TableHead,
//   TableHeader,
//   TableRow,
// } from "@/components/ui";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { LoadingState } from "@/components/shared/loading-state";
import { ExportDialog } from "@/components/shared/export-dialog";
import { useToast } from "@/hooks/use-toast";
import { useDebounce } from "@/hooks/use-debounce";
import { formatCompact, formatCurrency, formatRelativeTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface ContentRow {
  id: string;
  slug: string;
  title: string;
  status: string;
  access: "FREE" | "PAID" | "SUBSCRIBERS";
  priceCents: number;
  currencyCode: string;
  wordCount: number;
  viewCount: number;
  publishedAt: string | null;
  updatedAt: string;
}

interface DraftRow {
  id: string;
  title: string;
  type: "ARTICLE" | "BOOK" | "POST";
  wordCount: number;
  updatedAt: string;
  publishedAt: string | null;
  article: { id: string; slug: string; status: string } | null;
  book: { id: string; slug: string; status: string } | null;
}

type ExportTarget = {
  sourceType: "DRAFT" | "ARTICLE" | "BOOK";
  sourceId: string;
  title: string;
  complex: boolean;
} | null;

export default function PublishPage() {
  const t = useTranslations("publish");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<"ready" | "published">("ready");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [exportTarget, setExportTarget] = useState<ExportTarget>(null);
  const debounced = useDebounce(search, 300);

  const drafts = useQuery({
    queryKey: ["publish", "drafts", debounced],
    queryFn: () =>
      api.getPage<DraftRow>("/editor/drafts", {
        query: { pageSize: 50, sort: "updated", q: debounced || undefined },
      }),
    enabled: tab === "ready",
  });

  const articles = useQuery({
    queryKey: ["publish", "articles", page, debounced],
    queryFn: () =>
      api.getPage<ContentRow>("/articles", {
        query: { mine: true, page, pageSize: 15, q: debounced || undefined },
      }),
    enabled: tab === "published",
  });

  const books = useQuery({
    queryKey: ["publish", "books", page, debounced],
    queryFn: () =>
      api.getPage<ContentRow>("/books", {
        query: { mine: true, page, pageSize: 15, q: debounced || undefined },
      }),
    enabled: tab === "published",
  });

  const publishDraft = useMutation({
    mutationFn: (draftId: string) =>
      api.post<{ targetType: string; content: { id: string; slug: string } }>(
        `/editor/drafts/${draftId}/publish`,
        { access: "FREE", priceCents: 0 },
      ),
    onSuccess: (result) => {
      toast.success(t("published"));
      void queryClient.invalidateQueries({ queryKey: ["publish"] });
      setTab("published");
      setPage(1);
      void result;
    },
    onError: (error) =>
      toast.error(t("publishFailed"), error instanceof ApiClientError ? error.message : undefined),
  });

  const unpublish = useMutation({
    mutationFn: (payload: { targetType: "ARTICLE" | "BOOK"; targetId: string }) =>
      api.post("/publishing/unpublish", payload),
    onSuccess: () => {
      toast.success(t("unpublished"));
      void queryClient.invalidateQueries({ queryKey: ["publish"] });
    },
    onError: (error) =>
      toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined),
  });

  const readyDrafts = useMemo(
    () =>
      (drafts.data?.items ?? []).filter((draft) => draft.type !== "POST" && draft.wordCount > 0),
    [drafts.data],
  );

  const published = useMemo(() => {
    const rows = [
      ...(articles.data?.items ?? []).map((row) => ({ ...row, kind: "ARTICLE" as const })),
      ...(books.data?.items ?? []).map((row) => ({ ...row, kind: "BOOK" as const })),
    ];
    return rows.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [articles.data, books.data]);

  const totalPages = Math.max(
    articles.data?.meta.totalPages ?? 1,
    books.data?.meta.totalPages ?? 1,
  );
  const loading = tab === "ready" ? drafts.isLoading : articles.isLoading || books.isLoading;
  const errored = tab === "ready" ? drafts.isError : articles.isError || books.isError;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          <Link
            href="/editor"
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground"
          >
            <Rocket className="h-4 w-4" aria-hidden="true" />
            {t("openEditor")}
          </Link>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        {(["ready", "published"] as const).map((key) => (
          <Button
            key={key}
            variant={tab === key ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setTab(key);
              setPage(1);
            }}
          >
            {key === "ready" ? t("readyToPublish") : tCommon("published")}
          </Button>
        ))}

        <div className="relative ms-auto min-w-[220px] flex-1 sm:max-w-xs">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder={tCommon("searchPlaceholder")}
            className="ps-9"
          />
        </div>
      </div>

      {loading ? (
        <LoadingState />
      ) : errored ? (
        <ErrorState
          onRetry={() => {
            void drafts.refetch();
            void articles.refetch();
            void books.refetch();
          }}
        />
      ) : tab === "ready" ? (
        readyDrafts.length === 0 ? (
          <EmptyState
            icon={Rocket}
            title={t("nothingReady")}
            description={t("nothingReadyDesc")}
            action={
              <Link href="/editor">
                <Button>{t("openEditor")}</Button>
              </Link>
            }
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {readyDrafts.map((draft) => {
              const Icon = draft.type === "BOOK" ? BookOpen : FileText;
              const alreadyLive = Boolean(
                draft.article?.status === "PUBLISHED" || draft.book?.status === "PUBLISHED",
              );
              return (
                <Card key={draft.id} className="ink-card ink-card-hover grain">
                  <CardContent className="space-y-3 p-5">
                    <div className="flex items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[hsl(var(--ink)/0.12)]">
                        <Icon className="ink-text h-5 w-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{draft.title}</p>
                        <p className="text-[11px] tabular-nums text-muted-foreground">
                          {draft.wordCount.toLocaleString(locale)}{" "}
                          {tCommon("words", { count: "" }).trim()} ·{" "}
                          {formatRelativeTime(draft.updatedAt, locale)}
                        </p>
                      </div>
                      {alreadyLive && <Badge variant="success">{tCommon("published")}</Badge>}
                    </div>

                    <div className="flex flex-wrap gap-2 border-t pt-3">
                      <Link
                        href={`/editor/${draft.id}`}
                        className="inline-flex h-9 flex-1 items-center justify-center rounded-md border px-3 text-xs font-medium hover:bg-accent"
                      >
                        {tCommon("edit")}
                      </Link>
                      <Button
                        size="sm"
                        className="flex-1"
                        onClick={() => publishDraft.mutate(draft.id)}
                        loading={publishDraft.isPending && publishDraft.variables === draft.id}
                        disabled={publishDraft.isPending}
                      >
                        <Send className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                        {alreadyLive ? t("republish") : tCommon("publish")}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setExportTarget({
                            sourceType: "DRAFT",
                            sourceId: draft.id,
                            title: draft.title,
                            complex: locale === "ar",
                          })
                        }
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )
      ) : published.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title={t("nothingPublished")}
          description={t("nothingPublishedDesc")}
        />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{tCommon("title")}</TableHead>
                <TableHead>{tCommon("status")}</TableHead>
                <TableHead>{t("access")}</TableHead>
                <TableHead className="text-end">{tCommon("views")}</TableHead>
                <TableHead className="text-end">{tCommon("actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {published.map((row) => (
                <TableRow key={`${row.kind}-${row.id}`}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      {row.kind === "BOOK" ? (
                        <BookOpen className="teal-text h-4 w-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <FileText
                          className="h-4 w-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                      )}
                      <div className="min-w-0">
                        <Link
                          href={
                            row.kind === "BOOK" ? `/books/${row.slug}` : `/articles/${row.slug}`
                          }
                          className="block truncate font-medium hover:text-primary"
                        >
                          {row.title}
                        </Link>
                        <p className="text-[11px] text-muted-foreground">
                          {formatRelativeTime(row.updatedAt, locale)}
                        </p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={row.status === "PUBLISHED" ? "success" : "secondary"}>
                      {row.status}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {row.access === "FREE" ? (
                      <Badge variant="outline">{tCommon("free")}</Badge>
                    ) : (
                      <span className="text-xs font-semibold tabular-nums">
                        {row.access === "PAID"
                          ? formatCurrency(row.priceCents, row.currencyCode, locale)
                          : tCommon("subscribersOnly")}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {formatCompact(row.viewCount, locale)}
                  </TableCell>
                  <TableCell className="text-end">
                    <div className="flex justify-end gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setExportTarget({
                            sourceType: row.kind,
                            sourceId: row.id,
                            title: row.title,
                            complex: locale === "ar",
                          })
                        }
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                      {row.status === "PUBLISHED" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            unpublish.mutate({ targetType: row.kind, targetId: row.id })
                          }
                          disabled={unpublish.isPending}
                        >
                          {t("unpublish")}
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {totalPages > 1 && (
            <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
          )}
        </>
      )}

      {exportTarget && (
        <ExportDialog
          open
          onOpenChange={(open) => !open && setExportTarget(null)}
          sourceType={exportTarget.sourceType}
          sourceId={exportTarget.sourceId}
          title={exportTarget.title}
          complexScript={exportTarget.complex}
        />
      )}
    </div>
  );
}
