"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Package, Receipt, Search } from "lucide-react";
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

interface AdminProduct {
  id: string;
  slug: string;
  type: "ARTICLE" | "BOOK";
  title: string;
  priceCents: number;
  currencyCode: string;
  status: string;
  salesCount: number;
  publishedAt: string | null;
  seller: { id: string; username: string; name: string | null; avatarUrl: string | null };
}

interface AdminOrder {
  id: string;
  number: string;
  status: string;
  amountCents: number;
  platformFeeCents: number;
  sellerNetCents: number;
  currencyCode: string;
  refundAmountCents: number;
  paidAt: string | null;
  createdAt: string;
  buyer: { id: string; username: string; name: string | null; avatarUrl: string | null };
  seller: { id: string; username: string; name: string | null; avatarUrl: string | null };
  product: { id: string; title: string; slug: string };
}

const ORDER_STATUS_VARIANT: Record<string, "success" | "warning" | "destructive" | "secondary"> = {
  PAID: "success",
  PENDING: "warning",
  REFUNDED: "destructive",
  FAILED: "destructive",
  CANCELED: "secondary",
};

export default function AdminMarketplacePage() {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  const [view, setView] = useState<"products" | "orders">("products");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [orderStatus, setOrderStatus] = useState<string | undefined>(undefined);
  const debouncedSearch = useDebounce(search, 300);

  const products = useQuery({
    queryKey: ["admin", "marketplace", "products", page, debouncedSearch],
    queryFn: () =>
      api.getPage<AdminProduct>("/marketplace/items", {
        query: { page, pageSize: 20, q: debouncedSearch || undefined, sort: "recent" },
      }),
    enabled: view === "products",
  });

  const orders = useQuery({
    queryKey: ["admin", "marketplace", "orders", page, orderStatus],
    queryFn: () =>
      api.getPage<AdminOrder>("/orders", { query: { page, pageSize: 20, status: orderStatus } }),
    enabled: view === "orders",
  });

  const active = view === "products" ? products : orders;

  return (
    <div className="space-y-6">
      <PageHeader title={t("marketplaceSettings")} description={t("publicationsDesc")} />

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant={view === "products" ? "default" : "outline"}
          size="sm"
          onClick={() => {
            setView("products");
            setPage(1);
          }}
        >
          <Package className="me-1.5 h-4 w-4" aria-hidden="true" />
          {t("marketplaceSettings")}
        </Button>
        <Button
          variant={view === "orders" ? "default" : "outline"}
          size="sm"
          onClick={() => {
            setView("orders");
            setPage(1);
          }}
        >
          <Receipt className="me-1.5 h-4 w-4" aria-hidden="true" />
          {t("totalOrders")}
        </Button>

        {view === "products" ? (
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
        ) : (
          <div className="ms-auto flex flex-wrap gap-2">
            {[undefined, "PAID", "PENDING", "REFUNDED", "FAILED"].map((status) => (
              <Button
                key={status ?? "all"}
                variant={orderStatus === status ? "default" : "outline"}
                size="sm"
                onClick={() => {
                  setOrderStatus(status);
                  setPage(1);
                }}
              >
                {status ?? t("all")}
              </Button>
            ))}
          </div>
        )}
      </div>

      {active.isLoading ? (
        <LoadingState />
      ) : active.isError ? (
        <ErrorState onRetry={() => void active.refetch()} />
      ) : view === "products" ? (
        (products.data?.items.length ?? 0) === 0 ? (
          <EmptyState icon={Package} title={tCommon("noContent")} />
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{tCommon("title")}</TableHead>
                  <TableHead>{t("seller")}</TableHead>
                  <TableHead>{tCommon("status")}</TableHead>
                  <TableHead className="text-end">{t("amount")}</TableHead>
                  <TableHead className="text-end">{t("totalOrders")}</TableHead>
                  <TableHead>{t("requestedAt")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {products.data!.items.map((product) => (
                  <TableRow key={product.id}>
                    <TableCell>
                      <p className="font-medium">{product.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {product.type} · {product.slug}
                      </p>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Avatar
                          src={product.seller.avatarUrl}
                          name={product.seller.name ?? product.seller.username}
                          size="sm"
                        />
                        <span className="text-sm">
                          {product.seller.name ?? product.seller.username}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={product.status === "ACTIVE" ? "success" : "secondary"}>
                        {product.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-end tabular-nums">
                      {formatCurrency(product.priceCents, product.currencyCode, locale)}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">
                      {formatCompact(product.salesCount, locale)}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {product.publishedAt ? formatDate(product.publishedAt, locale) : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {products.data!.meta.totalPages > 1 && (
              <Pagination
                page={products.data!.meta.page}
                totalPages={products.data!.meta.totalPages}
                onPageChange={setPage}
              />
            )}
          </>
        )
      ) : (orders.data?.items.length ?? 0) === 0 ? (
        <EmptyState icon={Receipt} title={tCommon("noContent")} />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("order")}</TableHead>
                <TableHead>{t("user")}</TableHead>
                <TableHead>{t("seller")}</TableHead>
                <TableHead>{tCommon("status")}</TableHead>
                <TableHead className="text-end">{t("amount")}</TableHead>
                <TableHead className="text-end">{t("fee")}</TableHead>
                <TableHead>{t("date")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.data!.items.map((order) => (
                <TableRow key={order.id}>
                  <TableCell>
                    <p className="font-mono text-xs">{order.number}</p>
                    <p className="truncate text-xs text-muted-foreground">{order.product.title}</p>
                  </TableCell>
                  <TableCell className="text-sm">
                    {order.buyer.name ?? order.buyer.username}
                  </TableCell>
                  <TableCell className="text-sm">
                    {order.seller.name ?? order.seller.username}
                  </TableCell>
                  <TableCell>
                    <Badge variant={ORDER_STATUS_VARIANT[order.status] ?? "secondary"}>
                      {order.status}
                    </Badge>
                    {order.refundAmountCents > 0 && (
                      <p className="mt-1 text-[11px] text-destructive">
                        {formatCurrency(order.refundAmountCents, order.currencyCode, locale)}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {formatCurrency(order.amountCents, order.currencyCode, locale)}
                  </TableCell>
                  <TableCell className="teal-text text-end tabular-nums">
                    {formatCurrency(order.platformFeeCents, order.currencyCode, locale)}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {formatDate(order.createdAt, locale)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {orders.data!.meta.totalPages > 1 && (
            <Pagination
              page={orders.data!.meta.page}
              totalPages={orders.data!.meta.totalPages}
              onPageChange={setPage}
            />
          )}
        </>
      )}
    </div>
  );
}
