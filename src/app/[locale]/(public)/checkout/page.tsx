"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Lock, ShieldCheck, ShoppingBag } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
// import { Avatar, Badge, Button, Card, CardContent, Spinner } from "@/components/ui";
import { ErrorState } from "@/components/shared/error-state";
import { LoadingState } from "@/components/shared/loading-state";
import { PriceTag } from "@/components/marketplace/price-tag";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";

interface Lookup {
  product: {
    id: string;
    slug: string;
    title: string;
    type: "ARTICLE" | "BOOK";
    priceCents: number;
    currencyCode: string;
    status: string;
    seller: { id: string; username: string; name: string | null; avatarUrl: string | null };
  };
  owned: boolean;
  isAuthor: boolean;
}

function CheckoutInner() {
  const t = useTranslations("checkout");
  const tMarket = useTranslations("marketplace");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const toast = useToast();
  const searchParams = useSearchParams();
  const { user, status } = useAuth();

  const targetType = searchParams.get("targetType") as "ARTICLE" | "BOOK" | null;
  const targetId = searchParams.get("targetId");
  const [ready, setReady] = useState(false);

  useEffect(() => setReady(true), []);

  const lookup = useQuery({
    queryKey: ["checkout", targetType, targetId],
    queryFn: () => api.get<Lookup>("/marketplace/items", { query: { targetType, targetId } }),
    enabled: ready && Boolean(targetType && targetId),
    retry: false,
  });

  const checkout = useMutation({
    mutationFn: (productId: string) =>
      api.post<{ session: { redirectUrl: string; orderNumber: string } }>("/marketplace/checkout", {
        productId,
        locale,
      }),
    onSuccess: (result) => window.location.assign(result.session.redirectUrl),
    onError: (error) =>
      toast.error(
        tMarket("purchaseFailed"),
        error instanceof ApiClientError ? error.message : undefined,
      ),
  });

  if (!targetType || !targetId) {
    return (
      <Card>
        <CardContent className="space-y-4 p-10 text-center">
          <p className="text-sm text-muted-foreground">{tErrors("notFoundDesc")}</p>
          <Link
            href="/explore"
            className="inline-flex h-10 items-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground"
          >
            {t("backToExplore")}
          </Link>
        </CardContent>
      </Card>
    );
  }

  if (!ready || status === "loading" || lookup.isLoading) return <LoadingState className="py-20" />;

  if (!user) {
    const next = `/checkout?targetType=${targetType}&targetId=${targetId}`;
    return (
      <Card>
        <CardContent className="space-y-4 p-10 text-center">
          <Lock className="amber-text mx-auto h-8 w-8" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">{tErrors("unauthorized")}</p>
          <Link
            href={`/login?next=${encodeURIComponent(next)}`}
            className="inline-flex h-10 items-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground"
          >
            {/* CHANGE (i18n): common.login exists — no cast or hardcoded fallback needed. */}
            {tCommon("login")}
          </Link>
        </CardContent>
      </Card>
    );
  }

  if (lookup.isError || !lookup.data) {
    return <ErrorState onRetry={() => void lookup.refetch()} />;
  }

  const { product, owned, isAuthor } = lookup.data;
  const contentHref =
    product.type === "BOOK" ? `/books/${product.slug}` : `/articles/${product.slug}`;

  if (owned || isAuthor) {
    return (
      <Card>
        <CardContent className="space-y-4 p-10 text-center">
          <ShieldCheck className="teal-text mx-auto h-8 w-8" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">{tMarket("alreadyOwned")}</p>
          <Link
            href={contentHref}
            className="inline-flex h-10 items-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground"
          >
            {tMarket("readNow")}
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Link
        href={contentHref}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {tCommon("back")}
      </Link>

      <Card className="ink-card grain overflow-hidden">
        <div className="h-1.5 bg-gradient-to-r from-[hsl(var(--ink))] via-[hsl(var(--amber))] to-[hsl(var(--teal))]" />
        <CardContent className="space-y-6 p-6 sm:p-8">
          <div className="space-y-2">
            <Badge variant="secondary">{product.type}</Badge>
            <h1 className="text-2xl font-bold tracking-tight">{product.title}</h1>
          </div>

          <div className="flex items-center gap-3 rounded-lg border bg-muted/40 p-4">
            <Avatar
              src={product.seller.avatarUrl}
              name={product.seller.name ?? product.seller.username}
              size="md"
            />
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">
                {tCommon("by")}
              </p>
              <p className="truncate text-sm font-semibold">
                {product.seller.name ?? product.seller.username}
              </p>
            </div>
          </div>

          <div className="space-y-3 border-t pt-5">
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">{t("subtotal")}</span>
              <PriceTag
                access="PAID"
                priceCents={product.priceCents}
                currencyCode={product.currencyCode}
                size="lg"
              />
            </div>
            <div className="flex items-center justify-between border-t pt-3">
              <span className="text-sm font-semibold">{t("total")}</span>
              <PriceTag
                access="PAID"
                priceCents={product.priceCents}
                currencyCode={product.currencyCode}
                size="lg"
              />
            </div>
          </div>

          <Button
            size="lg"
            className="w-full"
            onClick={() => checkout.mutate(product.id)}
            loading={checkout.isPending}
            disabled={product.status !== "ACTIVE"}
          >
            <ShoppingBag className="me-2 h-4 w-4" aria-hidden="true" />
            {t("continueToPayment")}
          </Button>

          <p className="flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
            <ShieldCheck className="teal-text h-3.5 w-3.5" aria-hidden="true" />
            {tMarket("secureCheckout")}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <div className="mx-auto max-w-xl px-4 py-14 sm:px-6">
      <Suspense fallback={<LoadingState className="py-20" />}>
        <CheckoutInner />
      </Suspense>
    </div>
  );
}
