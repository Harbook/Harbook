"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { ArrowUpRight, Search, Users } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api-client";
import {
  Avatar,
  Badge,
  Button,
  Input,
  Pagination,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { PageHeader } from "@/components/shared/page-header";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { EmptyState } from "@/components/shared/empty-state";
import { useDebounce } from "@/hooks/use-debounce";
import { formatCompact, formatCurrency, formatDate } from "@/lib/format";

interface AuthorRow {
  id: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
  status: string;
  roleKey: string;
  articleCount: number;
  bookCount: number;
  followerCount: number;
  totalViews: number;
  totalRevenueCents: number;
  joinedAt: string;
}

const STATUSES = [undefined, "ACTIVE", "SUSPENDED", "BANNED"] as const;

export default function AdminAuthorsPage() {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebounce(search, 300);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin", "authors", page, status, debouncedSearch],
    queryFn: () =>
      api.getPage<AuthorRow>("/admin/authors", {
        query: { page, pageSize: 20, status, hasPublished: true, q: debouncedSearch || undefined },
      }),
  });

  return (
    <div className="space-y-6">
      <PageHeader title={t("authors")} description={t("authorsDesc")} />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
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
            aria-label={tCommon("search")}
          />
        </div>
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
      </div>

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (data?.items.length ?? 0) === 0 ? (
        <EmptyState icon={Users} title={t("noAuthors")} description={t("noAuthorsDesc")} />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("author")}</TableHead>
                <TableHead className="text-end">{t("articleCount")}</TableHead>
                <TableHead className="text-end">{t("bookCount")}</TableHead>
                <TableHead className="text-end">{t("followerCount")}</TableHead>
                <TableHead className="text-end">{tCommon("views")}</TableHead>
                <TableHead className="text-end">{tCommon("revenue")}</TableHead>
                <TableHead>{tCommon("status")}</TableHead>
                <TableHead className="text-end">{tCommon("actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data!.items.map((author) => (
                <TableRow key={author.id}>
                  <TableCell>
                    <Link
                      href={`/admin/authors/${author.id}`}
                      className="flex items-center gap-2.5 transition-colors hover:text-primary"
                    >
                      <Avatar
                        src={author.avatarUrl}
                        name={author.name ?? author.username}
                        size="md"
                      />
                      <div className="min-w-0">
                        <p className="truncate font-medium">{author.name ?? author.username}</p>
                        <p className="truncate text-xs text-muted-foreground">@{author.username}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {formatDate(author.joinedAt, locale)}
                        </p>
                      </div>
                    </Link>
                  </TableCell>
                  <TableCell className="text-end tabular-nums">{author.articleCount}</TableCell>
                  <TableCell className="text-end tabular-nums">{author.bookCount}</TableCell>
                  <TableCell className="text-end tabular-nums">
                    {formatCompact(author.followerCount, locale)}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {formatCompact(author.totalViews, locale)}
                  </TableCell>
                  <TableCell className="teal-text text-end font-semibold tabular-nums">
                    {formatCurrency(author.totalRevenueCents, "USD", locale)}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      <Badge
                        variant={
                          author.status === "ACTIVE"
                            ? "success"
                            : author.status === "SUSPENDED"
                              ? "warning"
                              : author.status === "BANNED"
                                ? "destructive"
                                : "secondary"
                        }
                      >
                        {author.status}
                      </Badge>
                      <Badge variant="outline" className="text-[10px]">
                        {author.roleKey}
                      </Badge>
                    </div>
                  </TableCell>
                  <TableCell className="text-end">
                    <Link
                      href={`/admin/authors/${author.id}`}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors hover:bg-accent"
                    >
                      {t("view")}
                      <ArrowUpRight className="h-3.5 w-3.5 rtl:-scale-x-100" aria-hidden="true" />
                    </Link>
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
    </div>
  );
}
