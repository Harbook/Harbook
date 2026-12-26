import { cache } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { prisma } from "@/server/database/prisma";
import { getProduct } from "@/server/marketplace/product.service";
import { hasEntitlement } from "@/server/content/entitlement.service";
import { buildPageMetadata } from "@/server/seo/metadata";
import { ContentJsonLd } from "@/components/seo/content-jsonld";
import { ProductDetail, type ProductDetailData } from "@/components/marketplace/product-detail";
import { isAppError } from "@/server/core/errors";

/**
 * CHANGE (seo-7): one cached row serves both the metadata and the Product
 * schema — price, currency, availability and seller come straight from the
 * database instead of being guessed from the viewer-shaped service payload.
 */
const loadProductSeo = cache((id: string) =>
  prisma.product.findUnique({
    where: { id },
    select: {
      title: true,
      description: true,
      coverImageUrl: true,
      priceCents: true,
      currencyCode: true,
      status: true,
      ratingAvg: true,
      ratingCount: true,
      seller: { select: { name: true, username: true } },
    },
  }),
);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}): Promise<Metadata> {
  const { locale, id } = await params;
  const t = await getTranslations({ locale, namespace: "seo" });
  const product = await loadProductSeo(id);

  if (!product) {
    return buildPageMetadata({
      locale,
      title: "Product",
      description: null,
      path: `/marketplace/${id}`,
      noIndex: true,
    });
  }

  return buildPageMetadata({
    locale,
    title: product.title,
    description: product.description,
    fallbackDescription: t("productFallbackDesc", {
      defaultValue: "{title} — available on the Harbook marketplace.",
      title: product.title,
    }),
    path: `/marketplace/${id}`,
    ogImages: product.coverImageUrl
      ? [{ url: product.coverImageUrl, alt: product.title }]
      : undefined,
    noIndex: product.status !== "ACTIVE",
  });
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const store = await cookies();
  const token = store.get(ACCESS_TOKEN_COOKIE)?.value;
  const session = token ? await verifyAccessToken(token) : null;

  let product: ProductDetailData;
  try {
    product = (await getProduct(id)) as unknown as ProductDetailData;
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") notFound();
    throw error;
  }

  const owned = session
    ? session.sub === product.seller.id ||
      (await hasEntitlement(session.sub, product.type, product.targetId))
    : false;
  const isAuthor = session?.sub === product.seller.id;

  const seo = await loadProductSeo(id);
  const tNav = await getTranslations({ locale, namespace: "nav" });

  return (
    <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
      {seo && (
        <ContentJsonLd
          kind="product"
          locale={locale}
          path={`/marketplace/${id}`}
          title={seo.title}
          description={seo.description}
          image={seo.coverImageUrl}
          priceCents={seo.priceCents}
          currencyCode={seo.currencyCode}
          sellerName={seo.seller.name ?? seo.seller.username}
          sellerUsername={seo.seller.username}
          ratingAvg={seo.ratingAvg}
          ratingCount={seo.ratingCount}
          available={seo.status === "ACTIVE"}
          breadcrumb={[
            { name: tNav("home"), path: "" },
            { name: tNav("marketplace"), path: "/marketplace" },
            { name: seo.title, path: `/marketplace/${id}` },
          ]}
        />
      )}
      <ProductDetail product={product} owned={owned} isAuthor={isAuthor} />
    </div>
  );
}
