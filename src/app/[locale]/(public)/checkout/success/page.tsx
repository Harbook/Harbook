"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { CheckCircle, Download } from "lucide-react";
import { api } from "@/lib/api-client";
// import { Button, Card, CardContent, Spinner } from "@/components/ui";
import { PageHeader } from "@/components/shared/page-header";
import { Link } from "@/i18n/navigation";
import { Spinner } from "@/components/ui/spinner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface OrderData {
  id: string;
  productId: string;
  productTitle: string;
  productSlug: string;
  productType: "ARTICLE" | "BOOK";
  amountCents: number;
  currencyCode: string;
  paidAt: string;
}

export default function CheckoutSuccessPage() {
  const t = useTranslations("checkout");
  const tCommon = useTranslations("common");
  const router = useRouter();
  const searchParams = useSearchParams();
  const orderId = searchParams.get("orderId");

  const [loading, setLoading] = useState(true);
  const [order, setOrder] = useState<OrderData | null>(null);

  useEffect(() => {
    if (!orderId) {
      setLoading(false);
      return;
    }

    const fetchOrder = async () => {
      try {
        const data = await api.get<OrderData>(`/marketplace/orders/${orderId}`);
        setOrder(data);
      } catch {
        // Silently fail — order might not be accessible yet
      } finally {
        setLoading(false);
      }
    };

    fetchOrder();
  }, [orderId]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  // const productUrl = order?.productType === "BOOK" 
  //   ? `/books/${order.productSlug}` 
  //   : `/articles/${order.productSlug}`;

  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <div className="text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-success/10">
          <CheckCircle className="h-10 w-10 text-success" />
        </div>
        <PageHeader 
          title={t("successTitle")} 
          description={t("successDesc")}
          className="mt-4"
        />
      </div>

      {order ? (
        <Card className="mt-6">
          <CardContent className="p-6">
            <div className="space-y-3">
              <div>
                <p className="text-sm text-muted-foreground">{t("product")}</p>
                <p className="font-semibold">{order.productTitle}</p>
              </div>

              <div>
                <p className="text-sm text-muted-foreground">{tCommon("date")}</p>
                <p>{new Date(order.paidAt).toLocaleString()}</p>
              </div>

              <div>
                <p className="text-sm text-muted-foreground">{t("orderId")}</p>
                <p className="font-mono text-sm">{order.id}</p>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Link
                href={
                  order.productType === "BOOK"
                    ? `/books/${order.productSlug}`
                    : `/articles/${order.productSlug}`
                }
                className="flex-1"
              >
                <Button className="w-full">
                  <Download className="me-2 h-4 w-4" />
                  {t("accessContent")}
                </Button>
              </Link>

              <Link href="/library" className="flex-1">
                <Button variant="outline" className="w-full">
                  {t("viewLibrary")}
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="mt-8 text-center">
          <p className="text-muted-foreground">{t("orderNotFound")}</p>

          <Button className="mt-4" onClick={() => router.push("/library")}>
            {t("viewLibrary")}
          </Button>
        </div>
      )}

      {!order && (
        <div className="mt-8 text-center">
          <p className="text-muted-foreground">{t("orderNotFound")}</p>
          <Button className="mt-4" onClick={() => router.push("/library")}>
            {t("viewLibrary")}
          </Button>
        </div>
      )}
    </div>
  );
}