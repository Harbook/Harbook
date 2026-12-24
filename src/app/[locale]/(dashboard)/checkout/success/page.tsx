import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CheckCircle2, Clock, Landmark, Package, XCircle } from "lucide-react";
import { Link, redirect } from "@/i18n/navigation";
import { prisma } from "@/server/database/prisma";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { decryptCredentials } from "@/server/payments/credentials.crypto";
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

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Buyer-facing bank details configured by the admin on a manual gateway. */
interface TransferInstructions {
  gatewayName: string;
  bankName: string | null;
  iban: string | null;
  swiftCode: string | null;
  beneficiaryName: string | null;
  notes: string | null;
  instructions: string | null;
}

/**
 * Reads only the buyer-facing fields of a manual gateway. publicConfig is
 * public by definition, and `instructions` is the one credential the manual
 * adapter explicitly marks as "shown to the buyer". Nothing else from the
 * credentials envelope is ever read or rendered.
 */
async function loadTransferInstructions(
  gatewayKey: string | undefined,
): Promise<TransferInstructions | null> {
  if (!gatewayKey) return null;

  const gateway = await prisma.paymentGateway.findUnique({
    where: { key: gatewayKey },
    select: { name: true, adapter: true, publicConfig: true, credentialsEncrypted: true },
  });
  if (!gateway || gateway.adapter !== "manual") return null;

  const config =
    gateway.publicConfig &&
    typeof gateway.publicConfig === "object" &&
    !Array.isArray(gateway.publicConfig)
      ? (gateway.publicConfig as Record<string, unknown>)
      : {};

  const text = (value: unknown): string | null =>
    typeof value === "string" && value.trim() !== "" ? value.trim() : null;

  let instructions: string | null = null;
  if (gateway.credentialsEncrypted) {
    try {
      const credentials = decryptCredentials<Record<string, unknown>>(gateway.credentialsEncrypted);
      instructions = text(credentials.instructions);
    } catch {
      instructions = null;
    }
  }

  return {
    gatewayName: gateway.name,
    bankName: text(config.bankName),
    iban: text(config.iban),
    swiftCode: text(config.swiftCode),
    beneficiaryName: text(config.beneficiaryName),
    notes: text(config.notes),
    instructions,
  };
}

/**
 * Post-checkout landing page for one-time purchases.
 *
 * Handles every arrival path on this single route:
 *  - card/redirect gateways: ?order=<id>&gateway=<key>
 *  - manual gateway: additionally ?orderId=<id>&reference=<ref>&pending=1
 *
 * The provider confirms payment asynchronously, so the order is always read
 * from the database. A manual transfer additionally renders the bank details
 * the buyer needs to complete the payment.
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
  // Accept both spellings: checkout.service sends `order`, the manual adapter
  // appends `orderId`. Older links keep working.
  const orderId = single(sp.order) ?? single(sp.orderId);
  const gatewayKey = single(sp.gateway);
  const reference = single(sp.reference);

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
  if (!orderId) notFound();

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    // CHANGE (wallet): gatewayKey is authoritative — the URL param is a hint.
    select: {
      id: true,
      number: true,
      buyerId: true,
      status: true,
      amountCents: true,
      currencyCode: true,
      gatewayKey: true,
      product: { select: { title: true, articleId: true, bookId: true } },
    },
  });

  // Ownership is enforced before any order detail is rendered.
  if (!order || order.buyerId !== session.sub) notFound();

  const t = await getTranslations("payments");
  const tCommon = await getTranslations("common");

  const paid = order.status === "PAID";
  const failed = order.status === "FAILED" || order.status === "CANCELED";
  // CHANGE (wallet): trust the gateway stored on the order, not the query
  // string, so a crafted ?gateway= cannot surface another provider's details.
  const transfer =
    paid || failed ? null : await loadTransferInstructions(order.gatewayKey ?? gatewayKey);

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

  const Icon = paid ? CheckCircle2 : failed ? XCircle : transfer ? Landmark : Clock;
  const tone = paid
    ? "bg-[hsl(var(--teal)/0.16)] teal-text"
    : failed
      ? "bg-destructive/10 text-destructive"
      : "bg-[hsl(var(--amber)/0.16)] amber-text";

  const title = paid
    ? t("purchaseComplete")
    : failed
      ? t("purchaseFailed")
      : transfer
        ? t("bankTransferTitle")
        : t("purchasePending");

  const body = paid
    ? t("purchaseCompleteDesc")
    : failed
      ? t("purchaseFailedDesc")
      : transfer
        ? t("bankTransferDesc")
        : t("purchasePendingDesc");

  const bankRows = transfer
    ? [
        { label: t("bankName"), value: transfer.bankName },
        { label: t("beneficiary"), value: transfer.beneficiaryName },
        { label: t("iban"), value: transfer.iban },
        { label: t("swiftCode"), value: transfer.swiftCode },
      ].filter((row): row is { label: string; value: string } => Boolean(row.value))
    : [];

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
            <h1 className="text-balance text-2xl font-bold tracking-tight">{title}</h1>
            <p className="text-pretty text-sm leading-7 text-muted-foreground">{body}</p>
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

          {/* Manual transfer: the buyer needs the details to actually pay. */}
          {transfer && (
            <div className="space-y-3 rounded-lg border border-[hsl(var(--amber)/0.4)] bg-[hsl(var(--amber)/0.06)] p-4 text-start">
              <p className="text-sm font-semibold">{transfer.gatewayName}</p>

              {bankRows.length > 0 && (
                <dl className="space-y-2 text-xs">
                  {bankRows.map((row) => (
                    <div key={row.label} className="flex flex-wrap justify-between gap-2">
                      <dt className="text-muted-foreground">{row.label}</dt>
                      <dd className="break-all font-mono font-medium">{row.value}</dd>
                    </div>
                  ))}
                </dl>
              )}

              {transfer.instructions && (
                <p className="whitespace-pre-wrap border-t pt-3 text-xs leading-6">
                  {transfer.instructions}
                </p>
              )}

              {transfer.notes && (
                <p className="text-[11px] leading-5 text-muted-foreground">{transfer.notes}</p>
              )}

              {reference && (
                <p className="border-t pt-3 text-[11px] font-medium">
                  {t("manualReferenceHint", { reference })}
                </p>
              )}
            </div>
          )}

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
