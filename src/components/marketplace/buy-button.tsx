"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useMutation, useQuery } from "@tanstack/react-query";
import { BookOpen, Lock, ShoppingBag } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
// import { Button, Spinner } from "@/components/ui";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/format";
import { Spinner } from "../ui/spinner";
import { Button } from "../ui/button";

export interface BuyButtonProps {
  targetType: "ARTICLE" | "BOOK";
  targetId: string;
  /** Content slug — used for the "read now" destination once owned. */
  targetSlug: string;
  /** Fallback display price from the content record (minor units). */
  priceCents: number;
  currencyCode: string;
  access: "FREE" | "PAID" | "SUBSCRIBERS";
  className?: string;
}

interface TargetLookup {
  product: { id: string; priceCents: number; currencyCode: string; status: string };
  owned: boolean;
  isAuthor: boolean;
}

export function BuyButton({
  targetType,
  targetId,
  targetSlug,
  priceCents,
  currencyCode,
  access,
  className,
}: BuyButtonProps) {
  const t = useTranslations("marketplace");
  const tCommon = useTranslations("common");
//   const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();
  const { user, status } = useAuth();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  const readHref = targetType === "BOOK" ? `/books/${targetSlug}` : `/articles/${targetSlug}`;

  const lookup = useQuery({
    queryKey: ["marketplace", "target", targetType, targetId],
    queryFn: () =>
      api.get<TargetLookup>("/marketplace/items", { query: { targetType, targetId } }),
    enabled: mounted && access === "PAID",
    retry: false,
    staleTime: 60_000,
  });

  const checkout = useMutation({
    mutationFn: (productId: string) =>
      api.post<{ session: { redirectUrl: string } }>("/marketplace/checkout", {
        productId,
        locale,
      }),
    onSuccess: (result) => {
      window.location.assign(result.session.redirectUrl);
    },
    onError: (error) => {
      toast.error(
        t("purchaseFailed"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  if (access === "FREE") return null;

  if (access === "SUBSCRIBERS") {
    return (
      <Link
        href="/pricing"
        className={
          className ??
          "inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-6 text-sm font-semibold text-primary-foreground"
        }
      >
        <Lock className="h-4 w-4" aria-hidden="true" />
        {tCommon("subscribersOnly")}
      </Link>
    );
  }

  if (!mounted || status === "loading") {
    return (
      <div className={className}>
        <Spinner />
      </div>
    );
  }

  if (!user) {
    return (
      <Link
        href={`/login?next=${encodeURIComponent(readHref)}`}
        className={
          className ??
          "inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-6 text-sm font-semibold text-primary-foreground"
        }
      >
        <ShoppingBag className="h-4 w-4" aria-hidden="true" />
        {t("buyNow")} · {formatCurrency(priceCents, currencyCode, locale)}
      </Link>
    );
  }

  if (lookup.isLoading) {
    return (
      <div className={className}>
        <Spinner />
      </div>
    );
  }

  if (lookup.isError || !lookup.data) {
    return (
      <p className="text-sm text-muted-foreground">
        {t("notAvailable")}
      </p>
    );
  }

  const { product, owned, isAuthor } = lookup.data;

  if (owned || isAuthor) {
    return (
      <Link
        href={readHref}
        className={
          className ??
          "inline-flex h-11 items-center gap-2 rounded-lg border px-6 text-sm font-semibold hover:bg-accent"
        }
      >
        <BookOpen className="h-4 w-4 teal-text" aria-hidden="true" />
        {t("readNow")}
      </Link>
    );
  }

  return (
    <div className={className}>
      <Button
        size="lg"
        onClick={() => checkout.mutate(product.id)}
        loading={checkout.isPending}
        disabled={product.status !== "ACTIVE"}
      >
        <ShoppingBag className="me-2 h-4 w-4" aria-hidden="true" />
        {t("buyNow")} · {formatCurrency(product.priceCents, product.currencyCode, locale)}
      </Button>
      <p className="mt-2 text-xs text-muted-foreground">{t("secureCheckout")}</p>
    </div>
  );
}