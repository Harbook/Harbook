"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { FileText, Plus, Search } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api-client";
// import { Button, Input, Pagination } from "@/components/ui";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { ArticleCardAdmin } from "@/components/dashboard/article-card-admin";
import { useDebounce } from "@/hooks/use-debounce";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";
import { Input } from "@/components/ui/input";

interface ArticleRow {
  id: string;
  title: string;
  slug: string;
  status: string;
  access: string;
  priceCents: number;
  currencyCode: string;
  wordCount: number;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  publishedAt: string | null;
  updatedAt: string;
  category: { name: string } | null;
}

const STATUSES = [undefined, "PUBLISHED", "DRAFT", "UNPUBLISHED", "ARCHIVED"] as const;

export default function MyArticlesPage() {
  const t = useTranslations("dashboard.articles");
  const tCommon = useTranslations("common");

  const [status, setStatus] = useState<string | undefined>(undefined);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const debounced = useDebounce(search, 300);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["dashboard", "articles", page, status, debounced],
    queryFn: () =>
      api.getPage<ArticleRow>("/articles", {
        query: {
          mine: true,
          page,
          pageSize: 12,
          status,
          q: debounced || undefined,
        },
      }),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          <Link href="/editor">
            <Button size="sm" className="gap-1.5">
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t("newArticle")}
            </Button>
          </Link>
        }
      />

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
            placeholder={t("searchPlaceholder")}
            className="ps-9"
          />
        </div>
        {STATUSES.map((s) => (
          <Button
            key={s ?? "all"}
            variant={status === s ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setStatus(s);
              setPage(1);
            }}
          >
            {s ?? tCommon("viewAll")}
          </Button>
        ))}
      </div>

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (data?.items.length ?? 0) === 0 ? (
        <EmptyState
          icon={FileText}
          title={t("empty")}
          description={t("emptyDesc")}
          action={
            <Link href="/editor">
              <Button className="gap-1.5">
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t("newArticle")}
              </Button>
            </Link>
          }
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data!.items.map((article) => (
              <ArticleCardAdmin key={article.id} article={article} />
            ))}
          </div>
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
