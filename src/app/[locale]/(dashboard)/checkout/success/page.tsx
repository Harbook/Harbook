import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CheckCircle2, Clock, Package, XCircle } from "lucide-react";
import { Link, redirect } from "@/i18n/navigation";
import { prisma } from "@/server/database/prisma";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { formatCurrency } from "@/lib/format";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "payments" });
  return { title: t("orderSummary"), robots: { index: false, follow: false } };
}

/**
 * Post-checkout landing page for one-time purchases.
 *
 * The provider confirms payment asynchronously through the webhook, so this
 * page reads the order straight from the database and never assumes success
 * from the redirect alone. A pending order shows an explicit waiting state.
 */
export default async function CheckoutSuccessPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const sp = await searchParams;
  const rawOrder = Array.isArray(sp.order) ? sp.order[0] : sp.order;
  const reference = Array.isArray(sp.reference) ? sp.reference[0] : sp.reference;

  const store = await cookies();
  const token = store.get(ACCESS_TOKEN_COOKIE)?.value;
  if (!token) {
    redirect({ href: "/login", locale });
    return null;
  }
  const session = await verifyAccessToken(token);
  if (!session) {
    redirect({ href: "/login", locale });
    return null;
  }
  if (!rawOrder) notFound();

  const order = await prisma.order.findUnique({
    where: { id: rawOrder },
    include: { product: { select: { title: true, articleId: true, bookId: true } } },
  });
  // Ownership is enforced before any order detail is rendered.
  if (!order || order.buyerId !== session.sub) notFound();

  const t = await getTranslations("payments");
  const tCommon = await getTranslations("common");

  const paid = order.status === "PAID";
  const failed = order.status === "FAILED" || order.status === "CANCELED";

  let contentHref: string | null = null;
  if (paid && order.product.articleId) {
    const article = await prisma.article.findUnique({
      where: { id: order.product.articleId },
      select: { slug: true },
    });
    if (article) contentHref = `/articles/${article.slug}`;
  } else if (paid && order.product.bookId) {
    const book = await prisma.book.findUnique({
      where: { id: order.product.bookId },
      select: { slug: true },
    });
    if (book) contentHref = `/books/${book.slug}`;
  }

  const Icon = paid ? CheckCircle2 : failed ? XCircle : Clock;
  const tone = paid
    ? "bg-[hsl(var(--teal)/0.16)] teal-text"
    : failed
      ? "bg-destructive/10 text-destructive"
      : "bg-[hsl(var(--amber)/0.16)] amber-text";

  return (
    <div className="mx-auto w-full max-w-xl space-y-6 py-10">
      <div className="ink-card grain overflow-hidden rounded-xl border">
        <div className="h-1.5 bg-gradient-to-r from-[hsl(var(--ink))] via-[hsl(var(--amber))] to-[hsl(var(--teal))]" />
        <div className="space-y-5 p-8 text-center">
          <span
            className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full ${tone}`}
          >
            <Icon className="h-8 w-8" aria-hidden="true" />
          </span>

          <div className="space-y-2">
            <h1 className="text-balance text-2xl font-bold tracking-tight">
              {paid ? t("purchaseComplete") : failed ? t("purchaseFailed") : t("purchasePending")}
            </h1>
            <p className="text-pretty text-sm leading-7 text-muted-foreground">
              {paid
                ? t("purchaseCompleteDesc")
                : failed
                  ? t("purchaseFailedDesc")
                  : t("purchasePendingDesc")}
            </p>
          </div>

          <div className="space-y-3 rounded-lg border bg-muted/30 p-4 text-start">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-semibold">{order.product.title}</p>
                <p className="truncate font-mono text-xs text-muted-foreground">{order.number}</p>
              </div>
              <span className="shrink-0 text-sm font-bold tabular-nums">
                {formatCurrency(order.amountCents, order.currencyCode, locale)}
              </span>
            </div>
            {reference && (
              <p className="border-t pt-3 font-mono text-[11px] text-muted-foreground">
                {t("paymentReference")}: {reference}
              </p>
            )}
          </div>

          <div className="flex flex-wrap justify-center gap-2 border-t pt-5">
            {contentHref ? (
              <Link
                href={contentHref}
                className="inline-flex h-10 items-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground"
              >
                {t("openContent")}
              </Link>
            ) : (
              <Link
                href="/library"
                className="inline-flex h-10 items-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground"
              >
                {t("goToLibrary")}
              </Link>
            )}
            <Link
              href="/dashboard/marketplace"
              className="inline-flex h-10 items-center gap-2 rounded-lg border px-5 text-sm font-medium hover:bg-accent"
            >
              <Package className="h-4 w-4" aria-hidden="true" />
              {tCommon("orders")}
            </Link>
          </div>

          {!paid && !failed && (
            <p className="text-[11px] leading-5 text-muted-foreground">
              {t("purchaseRefreshHint")}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
