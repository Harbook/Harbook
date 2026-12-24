"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/shared/error-state";
import { ItemGrid, PreviewModal, type MarketItem } from "@/components/marketplace";
import { ListForSaleDialog } from "@/components/marketplace/list-for-sale-dialog";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";

export default function SellerMarketplacePage() {
  const t = useTranslations("marketplace");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [preview, setPreview] = useState<MarketItem | null>(null);
  const [listOpen, setListOpen] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["marketplace", "mine", page],
    queryFn: () =>
      api.getPage<MarketItem>("/marketplace/items", {
        query: { mine: true, page, pageSize: 12, sort: "recent" },
      }),
  });

  const pauseMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "ACTIVE" | "PAUSED" }) =>
      api.patch(`/marketplace/items/${id}`, { status }),
    onSuccess: () => {
      toast.success(t("listingUpdated"));
      void queryClient.invalidateQueries({ queryKey: ["marketplace"] });
    },
    onError: (error) =>
      toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined),
  });

  const handleToggleStatus = (item: MarketItem) => {
    pauseMutation.mutate({
      id: item.id,
      status: item.status === "ACTIVE" ? "PAUSED" : "ACTIVE",
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("myListings")}
        description={t("myListingsDesc")}
        actions={
          <Button onClick={() => setListOpen(true)}>
            <Plus className="me-2 h-4 w-4" aria-hidden="true" />
            {t("listForSale")}
          </Button>
        }
      />

      {isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (
        <>
          <ItemGrid
            items={data?.items ?? []}
            loading={isLoading}
            onPreview={setPreview}
            onToggleStatus={handleToggleStatus}
            togglingId={pauseMutation.isPending ? (pauseMutation.variables?.id ?? null) : null}
          />
          {data?.meta && data.meta.totalPages > 1 && (
            <Pagination
              page={data.meta.page}
              totalPages={data.meta.totalPages}
              onPageChange={setPage}
            />
          )}
        </>
      )}

      <PreviewModal
        item={preview}
        open={preview !== null}
        onOpenChange={(open) => !open && setPreview(null)}
      />

      <ListForSaleDialog open={listOpen} onOpenChange={setListOpen} />
    </div>
  );
}
