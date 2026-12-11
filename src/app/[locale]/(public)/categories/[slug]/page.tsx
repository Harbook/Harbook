import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChevronLeft, FolderTree } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { prisma } from "@/server/database/prisma";
import { listArticles, listBooks } from "@/server/content/content.service";
import { ArticleGrid } from "@/components/articles/article-grid";
import { BookCard, type BookCardData } from "@/components/books/book-card";
import { CategoryCard, type CategoryData } from "@/components/categories/category-card";
import { AmbientCover } from "@/components/shared/ambient-cover";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const category = await prisma.category.findUnique({ where: { slug } });
  if (!category || !category.isActive) return { title: "Category" };
  return {
    title: category.name,
    description: category.description ?? undefined,
    alternates: { canonical: `/categories/${slug}` },
  };
}

export default async function CategoryDetailPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  setRequestLocale(locale);

  const t = await getTranslations();

  const category = await prisma.category.findUnique({
    where: { slug },
    include: {
      parent: { select: { id: true, slug: true, name: true } },
      children: {
        where: { isActive: true },
        orderBy: { sortOrder: "asc" },
        include: {
          _count: {
            select: {
              articles: { where: { status: "PUBLISHED" } },
              books: { where: { status: "PUBLISHED" } },
            },
          },
        },
      },
      _count: {
        select: {
          articles: { where: { status: "PUBLISHED" } },
          books: { where: { status: "PUBLISHED" } },
        },
      },
    },
  });

  if (!category || !category.isActive) notFound();

  const [articlesResult, booksResult] = await Promise.all([
    listArticles(
      { page: 1, pageSize: 12, sort: "recent", order: "desc", categorySlug: slug },
      { userId: null, permissions: [] },
    ),
    listBooks(
      { page: 1, pageSize: 12, sort: "recent", order: "desc", categorySlug: slug },
      { userId: null, permissions: [] },
    ),
  ]);

  const children: CategoryData[] = category.children.map((child) => ({
    id: child.id,
    slug: child.slug,
    name: child.name,
    description: child.description,
    coverImageUrl: child.coverImageUrl,
    articleCount: child._count.articles,
    bookCount: child._count.books,
  }));

  const totalItems = articlesResult.meta.total + booksResult.meta.total;

  return (
    <div className="relative isolate mx-auto max-w-[1400px] space-y-10 px-4 py-14 sm:px-6">
      {/* Ambient backdrop tinted by this category's own cover. */}
      <AmbientCover coverUrl={category.coverImageUrl} intensity="soft" />

      <header className="space-y-5">
        <Link
          href="/categories"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          {t("nav.categories")}
        </Link>

        {category.parent && (
          <Link
            href={`/categories/${category.parent.slug}`}
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            {category.parent.name}
          </Link>
        )}

        <div className="flex items-start gap-4">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[hsl(var(--violet)/0.14)]">
            <FolderTree className="h-7 w-7 text-[hsl(var(--violet))]" aria-hidden="true" />
          </span>
          <div className="space-y-2">
            <h1 className="text-balance text-3xl font-bold tracking-tight sm:text-4xl">
              {category.name}
            </h1>
            {category.description && (
              <p className="max-w-2xl text-pretty leading-8 text-muted-foreground">
                {category.description}
              </p>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <Badge variant="secondary" className="tabular-nums">
                {articlesResult.meta.total} {t("common.articles")}
              </Badge>
              <Badge variant="secondary" className="tabular-nums">
                {booksResult.meta.total} {t("common.books")}
              </Badge>
            </div>
          </div>
        </div>
      </header>

      {children.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold tracking-tight">{t("categories.subcategories")}</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {children.map((child) => (
              <CategoryCard key={child.id} category={child} />
            ))}
          </div>
        </section>
      )}

      {totalItems === 0 ? (
        <EmptyState
          icon={FolderTree}
          title={t("categories.emptyCategory")}
          description={t("categories.emptyCategoryDesc")}
        />
      ) : (
        <div className="space-y-10">
          {articlesResult.items.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-xl font-semibold tracking-tight">{t("nav.articles")}</h2>
                {articlesResult.meta.total > articlesResult.items.length && (
                  <Link
                    href={`/articles?category=${slug}`}
                    className="text-sm font-medium text-primary hover:underline"
                  >
                    {t("common.viewAll")}
                  </Link>
                )}
              </div>
              <ArticleGrid articles={articlesResult.items} locale={locale} featureFirst />
            </section>
          )}

          {booksResult.items.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-xl font-semibold tracking-tight">{t("nav.books")}</h2>
                {booksResult.meta.total > booksResult.items.length && (
                  <Link
                    href={`/books?category=${slug}`}
                    className="text-sm font-medium text-primary hover:underline"
                  >
                    {t("common.viewAll")}
                  </Link>
                )}
              </div>
              <div className="grid gap-5 lg:grid-cols-2 xl:grid-cols-3">
                {booksResult.items.map((book) => (
                  <BookCard key={book.id} book={book as unknown as BookCardData} locale={locale} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
