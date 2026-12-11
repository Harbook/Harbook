"use client";

import { useMutation } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { BookOpen, FileText, ShoppingCart } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { AmbientCover } from "@/components/shared/ambient-cover";
import { formatCompact, formatCurrency } from "@/lib/format";
import { Card, CardContent } from "../ui/card";
import { Badge } from "../ui/badge";
import { Avatar } from "../ui/avatar";
import { Button } from "../ui/button";

export interface ProductDetailData {
  id: string;
  type: "ARTICLE" | "BOOK";
  targetId: string;
  targetSlug: string;
  title: string;
  description: string | null;
  coverImageUrl: string | null;
  priceCents: number;
  currencyCode: string;
  status: string;
  salesCount: number;
  seller: { id: string; username: string; name: string | null; avatarUrl: string | null };
}

export interface ProductDetailProps {
  product: ProductDetailData;
  owned: boolean;
  isAuthor: boolean;
}

export function ProductDetail({ product, owned, isAuthor }: ProductDetailProps) {
  const t = useTranslations("marketplace");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const toast = useToast();
  const { user } = useAuth();

  /**
   * Checkout is initiated through /payments/intent, which resolves the target
   * content and the active gateway. The previous /marketplace/checkout endpoint
   * with a productId payload does not exist.
   */
  const checkout = useMutation({
    mutationFn: () =>
      api.post<{ session: { redirectUrl: string } }>("/payments/intent", {
        targetType: product.type,
        targetId: product.targetId,
        locale,
      }),
    onSuccess: ({ session }) => window.location.assign(session.redirectUrl),
    onError: (error) =>
      toast.error(t("purchaseFailed"), error instanceof ApiClientError ? error.message : undefined),
  });

  const Icon = product.type === "BOOK" ? BookOpen : FileText;
  const contentHref =
    product.type === "BOOK" ? `/books/${product.targetSlug}` : `/articles/${product.targetSlug}`;

  return (
    <div className="relative isolate">
      <AmbientCover coverUrl={product.coverImageUrl} intensity="strong" className="rounded-xl" />

      <Card className="ink-card grain overflow-hidden">
        <div className="h-1.5 bg-gradient-to-r from-[hsl(var(--ink))] via-[hsl(var(--amber))] to-[hsl(var(--teal))]" />
        <CardContent className="grid gap-6 p-6 sm:p-8 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-5">
            {product.coverImageUrl && (
              <div className="relative aspect-[16/9] overflow-hidden rounded-xl">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={product.coverImageUrl} alt="" className="h-full w-full object-cover" />
              </div>
            )}

            <div className="space-y-3">
              <Badge variant="outline" className="gap-1">
                <Icon className="h-3 w-3" aria-hidden="true" />
                {product.type}
              </Badge>
              <h1 className="text-balance text-3xl font-bold tracking-tight sm:text-4xl">
                {product.title}
              </h1>
              {product.description && (
                <p className="text-pretty leading-8 text-muted-foreground">{product.description}</p>
              )}
            </div>

            <div className="flex items-center gap-3 border-t pt-5">
              <Link
                href={`/authors/${product.seller.username}`}
                className="group flex items-center gap-3"
              >
                <Avatar
                  src={product.seller.avatarUrl}
                  name={product.seller.name ?? product.seller.username}
                  size="md"
                />
                <div>
                  <p className="text-sm font-semibold group-hover:text-primary">
                    {product.seller.name ?? product.seller.username}
                  </p>
                  <p className="text-xs text-muted-foreground">@{product.seller.username}</p>
                </div>
              </Link>
            </div>
          </div>

          <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
            <Card className="border-[hsl(var(--ink)/0.4)]">
              <CardContent className="space-y-4 p-5">
                <div className="space-y-1 text-center">
                  <p className="text-xs uppercase tracking-wider text-muted-foreground">
                    {t("price")}
                  </p>
                  <p className="teal-text text-3xl font-bold tabular-nums">
                    {formatCurrency(product.priceCents, product.currencyCode, locale)}
                  </p>
                </div>

                {owned || isAuthor ? (
                  <Link
                    href={contentHref}
                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground"
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {t("readNow")}
                  </Link>
                ) : user ? (
                  <Button
                    className="w-full"
                    size="lg"
                    onClick={() => checkout.mutate()}
                    loading={checkout.isPending}
                    disabled={product.status !== "ACTIVE"}
                  >
                    <ShoppingCart className="me-2 h-4 w-4" aria-hidden="true" />
                    {t("buyNow")}
                  </Button>
                ) : (
                  <Link
                    href={`/login?next=${encodeURIComponent(contentHref)}`}
                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground"
                  >
                    {tCommon("login")}
                  </Link>
                )}

                <div className="space-y-2 border-t pt-4 text-xs text-muted-foreground">
                  <div className="flex items-center justify-between">
                    <span>{t("sales")}</span>
                    <span className="tabular-nums">
                      {formatCompact(product.salesCount, locale)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>{t("secureCheckout")}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </aside>
        </CardContent>
      </Card>
    </div>
  );
}
