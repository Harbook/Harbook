import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { prisma } from "@/server/database/prisma";
import { buildPageMetadata } from "@/server/seo/metadata";
import { ContentJsonLd } from "@/components/seo/content-jsonld";
import { BookReader } from "./book-reader";

/**
 * CHANGE (seo): description comes from the book's OWN description field, with
 * the subtitle as a second source before any generic fallback. Canonical
 * includes the locale, hreflang pairs en/ar, OG carries publication times and
 * the author byline. Unpublished books stay noindex.
 * CHANGE (seo-7): the factory now fits the title to the SERP budget, so a long
 * title + subtitle can no longer push "| Harbook" out of the visible result.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const t = await getTranslations({ locale, namespace: "seo" });

  const book = await prisma.book.findUnique({
    where: { slug },
    select: {
      title: true,
      subtitle: true,
      description: true,
      coverImageUrl: true,
      status: true,
      publishedAt: true,
      updatedAt: true,
      author: { select: { username: true, name: true } },
    },
  });

  if (!book || book.status !== "PUBLISHED") {
    return buildPageMetadata({
      locale,
      title: book?.title ?? "Book",
      description: null,
      path: `/books/${slug}`,
      noIndex: true,
    });
  }

  const authorDisplay = book.author.name ?? `@${book.author.username}`;
  const title = book.subtitle ? `${book.title} — ${book.subtitle}` : book.title;

  return buildPageMetadata({
    locale,
    title,
    description: book.description ?? book.subtitle,
    fallbackDescription: t("bookFallbackDesc", {
      defaultValue: "{title} — a book by {author}. Read it on Harbook.",
      title: book.title,
      author: authorDisplay,
    }),
    path: `/books/${slug}`,
    type: "book",
    ogImages: book.coverImageUrl
      ? [{ url: book.coverImageUrl, alt: book.title }]
      : undefined,
    publishedTime: book.publishedAt?.toISOString() ?? null,
    modifiedTime: book.updatedAt.toISOString(),
    authors: [authorDisplay],
  });
}

/**
 * Server component that fetches initial book data and passes it to the client
 * reader, so the first paint is server-rendered.
 * CHANGE (seo-7): the select also carries isbn / pageCount / dates — extra
 * fields are structurally compatible with BookReader's prop and let the Book
 * schema describe the edition properly.
 */
export default async function BookPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const tNav = await getTranslations({ locale, namespace: "nav" });

  const initialBook = await prisma.book.findUnique({
    where: { slug, status: "PUBLISHED" },
    select: {
      id: true,
      slug: true,
      title: true,
      subtitle: true,
      description: true,
      coverImageUrl: true,
      access: true,
      priceCents: true,
      currencyCode: true,
      wordCount: true,
      viewCount: true,
      ratingAvg: true,
      ratingCount: true,
      language: true,
      isbn: true,
      pageCount: true,
      publishedAt: true,
      updatedAt: true,
      author: {
        select: { id: true, username: true, name: true, avatarUrl: true },
      },
      category: {
        select: { id: true, slug: true, name: true },
      },
    },
  });

  return (
    <>
      {initialBook && (
        <ContentJsonLd
          kind="book"
          locale={locale}
          path={`/books/${slug}`}
          title={initialBook.title}
          subtitle={initialBook.subtitle}
          description={initialBook.description}
          image={initialBook.coverImageUrl}
          authorName={initialBook.author.name ?? initialBook.author.username}
          authorUsername={initialBook.author.username}
          language={initialBook.language}
          isbn={initialBook.isbn}
          pageCount={initialBook.pageCount}
          publishedAt={initialBook.publishedAt?.toISOString() ?? null}
          modifiedAt={initialBook.updatedAt.toISOString()}
          ratingAvg={initialBook.ratingAvg}
          ratingCount={initialBook.ratingCount}
          access={initialBook.access}
          priceCents={initialBook.priceCents}
          currencyCode={initialBook.currencyCode}
          breadcrumb={[
            { name: tNav("home"), path: "" },
            { name: tNav("books"), path: "/books" },
            ...(initialBook.category
              ? [
                  {
                    name: initialBook.category.name,
                    path: `/categories/${initialBook.category.slug}`,
                  },
                ]
              : []),
            { name: initialBook.title, path: `/books/${slug}` },
          ]}
        />
      )}
      <BookReader slug={slug} initialBook={initialBook ?? undefined} />
    </>
  );
}