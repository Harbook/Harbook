"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Megaphone, Search } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { LoadingState } from "@/components/shared/loading-state";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { useDebounce } from "@/hooks/use-debounce";
import { OpportunityCard } from "@/components/collaboration/opportunity-card";
import { useBrowseOpportunities } from "@/hooks/use-collaboration-opportunities";

export default function OpportunitiesPage() {
  const t = useTranslations("collaboration.opportunities");
  const tCommon = useTranslations("common");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const debounced = useDebounce(search, 300);

  const list = useBrowseOpportunities(page, debounced.trim());

  return (
    <div className="mx-auto max-w-[1100px] space-y-6 px-4 py-12 sm:px-6">
      <PageHeader title={t("browseTitle")} description={t("browseDesc")} />

      <div className="relative max-w-md">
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

      {list.isLoading ? (
        <LoadingState />
      ) : list.isError ? (
        <ErrorState onRetry={() => void list.refetch()} />
      ) : (list.data?.items.length ?? 0) === 0 ? (
        <EmptyState icon={Megaphone} title={t("emptyBrowse")} description={t("emptyBrowseDesc")} />
      ) : (
        <>
          <div className="grid gap-5 lg:grid-cols-2">
            {list.data!.items.map((item) => (
              <OpportunityCard key={item.id} opportunity={item} />
            ))}
          </div>
          {(list.data?.meta.totalPages ?? 1) > 1 && (
            <Pagination
              page={list.data!.meta.page}
              totalPages={list.data!.meta.totalPages}
              onPageChange={setPage}
            />
          )}
        </>
      )}
    </div>
  );
}
