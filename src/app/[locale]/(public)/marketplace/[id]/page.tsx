import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { getProduct } from "@/server/marketplace/product.service";
import { hasEntitlement } from "@/server/content/entitlement.service";
import { ProductDetail, type ProductDetailData } from "@/components/marketplace/product-detail";
import { isAppError } from "@/server/core/errors";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  try {
    const product = await getProduct(id);
    return { title: product.title, description: product.description ?? undefined };
  } catch {
    return { title: "Product" };
  }
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const t = await getTranslations();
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

  return (
    <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
      <ProductDetail product={product} owned={owned} isAuthor={isAuthor} />
    </div>
  );
}
