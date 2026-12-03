"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import {
  BookOpen,
  Download,
  Eye,
  Layers,
  MoreHorizontal,
  Search,
  Send,
  Trash2,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
// import {
//   Badge,
//   Button,
//   DropdownMenu,
//   DropdownMenuContent,
//   DropdownMenuItem,
//   DropdownMenuTrigger,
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
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ExportDialog } from "@/components/shared/export-dialog";
import { useToast } from "@/hooks/use-toast";
import { useDebounce } from "@/hooks/use-debounce";
import { formatCompact, formatCurrency, formatRelativeTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown";
import { Pagination } from "@/components/ui/pagination";

interface BookRow {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  status: string;
  access: "FREE" | "PAID" | "SUBSCRIBERS";
  priceCents: number;
  currencyCode: string;
  wordCount: number;
  chapterCount: number;
  viewCount: number;
  ratingAvg: number;
  ratingCount: number;
  publishedAt: string | null;
  updatedAt: string;
}

const STATUSES = [undefined, "PUBLISHED", "DRAFT", "UNPUBLISHED", "ARCHIVED"] as const;

export default function MyBooksPage() {
  const t = useTranslations("myContent");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [archiveTarget, setArchiveTarget] = useState<BookRow | null>(null);
  const [exportTarget, setExportTarget] = useState<BookRow | null>(null);
  const debounced = useDebounce(search, 300);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["my-books", page, status, debounced],
    queryFn: () =>
      api.getPage<BookRow>("/books", {
        query: { mine: true, page, pageSize: 15, status, q: debounced || undefined },
      }),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["my-books"] });
  const onError = (error: unknown) =>
    toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined);

  const publish = useMutation({
    mutationFn: (id: string) =>
      api.post("/publishing/publish", { targetType: "BOOK", targetId: id }),
    onSuccess: () => {
      toast.success(t("published"));
      void invalidate();
    },
    onError,
  });

  const unpublish = useMutation({
    mutationFn: (id: string) =>
      api.post("/publishing/unpublish", { targetType: "BOOK", targetId: id }),
    onSuccess: () => {
      toast.success(t("unpublished"));
      void invalidate();
    },
    onError,
  });

  const archive = useMutation({
    mutationFn: (id: string) => api.del(`/books/${id}`),
    onSuccess: () => {
      toast.success(t("archived"));
      setArchiveTarget(null);
      void invalidate();
    },
    onError,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("books")}
        description={t("booksDesc")}
        actions={
          <Link
            href="/chapters"
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground"
          >
            <Layers className="h-4 w-4" aria-hidden="true" />
            {t("manageChapters")}
          </Link>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        {STATUSES.map((value) => (
          <Button
            key={value ?? "all"}
            variant={status === value ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setStatus(value);
              setPage(1);
            }}
          >
            {value ?? t("all")}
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

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (data?.items.length ?? 0) === 0 ? (
        <EmptyState
          icon={BookOpen}
          title={t("emptyBooks")}
          description={t("emptyBooksDesc")}
          action={
            <Link href="/editor">
              <Button>{t("newBook")}</Button>
            </Link>
          }
        />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{tCommon("title")}</TableHead>
                <TableHead>{tCommon("status")}</TableHead>
                <TableHead>{t("chapters")}</TableHead>
                <TableHead>{t("access")}</TableHead>
                <TableHead className="text-end">{tCommon("views")}</TableHead>
                <TableHead className="text-end">{tCommon("actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data!.items.map((book) => (
                <TableRow key={book.id}>
                  <TableCell>
                    <Link
                      href={`/books/${book.slug}`}
                      className="block truncate font-medium hover:text-primary"
                    >
                      {book.title}
                    </Link>
                    <p className="text-[11px] text-muted-foreground">
                      {book.subtitle ?? formatRelativeTime(book.updatedAt, locale)}
                    </p>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        book.status === "PUBLISHED"
                          ? "success"
                          : book.status === "ARCHIVED"
                            ? "destructive"
                            : "secondary"
                      }
                    >
                      {book.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="tabular-nums">{book.chapterCount}</TableCell>
                  <TableCell>
                    {book.access === "FREE" ? (
                      <Badge variant="outline">{tCommon("free")}</Badge>
                    ) : (
                      <span className="text-xs font-semibold tabular-nums">
                        {book.access === "PAID"
                          ? formatCurrency(book.priceCents, book.currencyCode, locale)
                          : tCommon("subscribersOnly")}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {formatCompact(book.viewCount, locale)}
                  </TableCell>
                  <TableCell className="text-end">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          aria-label={tCommon("actions")}
                        >
                          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem asChild>
                          <Link href={`/books/${book.slug}`}>
                            <Eye className="me-2 h-4 w-4" aria-hidden="true" />
                            {tCommon("preview")}
                          </Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem asChild>
                          <Link href="/chapters">
                            <Layers className="me-2 h-4 w-4" aria-hidden="true" />
                            {t("manageChapters")}
                          </Link>
                        </DropdownMenuItem>
                        {book.status === "PUBLISHED" ? (
                          <DropdownMenuItem onClick={() => unpublish.mutate(book.id)}>
                            <Send className="me-2 h-4 w-4" aria-hidden="true" />
                            {t("unpublish")}
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem onClick={() => publish.mutate(book.id)}>
                            <Send className="me-2 h-4 w-4" aria-hidden="true" />
                            {tCommon("publish")}
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onClick={() => setExportTarget(book)}>
                          <Download className="me-2 h-4 w-4" aria-hidden="true" />
                          {t("export")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="text-destructive"
                          onClick={() => setArchiveTarget(book)}
                        >
                          <Trash2 className="me-2 h-4 w-4" aria-hidden="true" />
                          {t("archive")}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {data!.meta.totalPages > 1 && (
            <Pagination
              page={data!.meta.page}
              totalPages={data!.meta.totalPages}
              onPageChange={setPage}
            />
          )}
        </>
      )}

      <ConfirmDialog
        open={archiveTarget !== null}
        onOpenChange={(open) => !open && setArchiveTarget(null)}
        title={t("archive")}
        description={archiveTarget?.title}
        confirmLabel={t("archive")}
        destructive
        onConfirm={async () => {
          if (archiveTarget) await archive.mutateAsync(archiveTarget.id);
        }}
      />

      {exportTarget && (
        <ExportDialog
          open
          onOpenChange={(open) => !open && setExportTarget(null)}
          sourceType="BOOK"
          sourceId={exportTarget.id}
          title={exportTarget.title}
          complexScript={locale === "ar"}
        />
      )}
    </div>
  );
}
