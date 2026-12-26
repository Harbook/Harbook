import type { Metadata } from "next";
import { BookOpen, FileText, FolderTree } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { prisma } from "@/server/database/prisma";
import { listCategories } from "@/server/content/content.service";
import { buildPageMetadata } from "@/server/seo/metadata";
import { EmptyState } from "@/components/shared/empty-state";
import { truncate } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

/**
 * CHANGE (seo): title-only metadata (no description, no canonical) replaced
 * with a description built from the live taxonomy: how many active categories
 * exist and the first few topic names. Canonical + hreflang include the locale.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "seo" });
  const tNav = await getTranslations({ locale, namespace: "nav" });

  const [count, featured] = await Promise.all([
    prisma.category.count({ where: { isActive: true } }),
    prisma.category.findMany({
      where: { isActive: true },
      take: 4,
      orderBy: { sortOrder: "asc" },
      select: { name: true },
    }),
  ]);

  return buildPageMetadata({
    locale,
    title: tNav("categories"),
    description: t("categoriesDesc", {
      defaultValue: "Browse Harbook by topic — {count} categories including {categories}.",
      count,
      categories: featured.map((c) => c.name).join(locale === "ar" ? "، " : ", "),
    }),
    path: "/categories",
  });
}

export default async function CategoriesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations();
  const categories = await listCategories(false);

  const roots = categories.filter((category) => !category.parentId);
  const childrenOf = (id: string) => categories.filter((category) => category.parentId === id);

  return (
    <div className="mx-auto max-w-[1200px] space-y-10 px-4 py-14 sm:px-6">
      <header className="space-y-4">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[hsl(var(--violet)/0.14)]">
            <FolderTree className="h-5 w-5 text-[hsl(var(--violet))]" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t("nav.categories")}</h1>
            <p className="text-sm text-muted-foreground">{t("categories.desc")}</p>
          </div>
        </div>
        <div className="rule-line h-px w-full" aria-hidden="true" />
      </header>

      {roots.length === 0 ? (
        <EmptyState icon={FolderTree} title={t("categories.empty")} />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {roots.map((category) => {
            const children = childrenOf(category.id);
            const total = category.stats.articles + category.stats.books;
            return (
              <Card
                key={category.id}
                className="ink-card ink-card-hover grain flex h-full flex-col"
              >
                <CardContent className="flex flex-1 flex-col gap-4 p-6">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-lg font-semibold tracking-tight">
                      <Link
                        href={`/categories/${category.slug}`}
                        className="transition-colors hover:text-primary"
                      >
                        {category.name}
                      </Link>
                    </h2>
                    <Badge variant="secondary" className="shrink-0 tabular-nums">
                      {total}
                    </Badge>
                  </div>

                  {category.description && (
                    <p className="text-pretty text-xs leading-6 text-muted-foreground">
                      {truncate(category.description, 140)}
                    </p>
                  )}

                  <div className="flex gap-3 text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <FileText className="h-3 w-3" aria-hidden="true" />
                      {category.stats.articles}
                    </span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <BookOpen className="h-3 w-3" aria-hidden="true" />
                      {category.stats.books}
                    </span>
                  </div>

                  {children.length > 0 && (
                    <div className="mt-auto flex flex-wrap gap-1.5 border-t pt-3">
                      {children.map((child) => (
                        <Link key={child.id} href={`/categories/${child.slug}`}>
                          <Badge
                            variant="outline"
                            className="text-[10px] transition-colors hover:bg-accent"
                          >
                            {child.name}
                          </Badge>
                        </Link>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
