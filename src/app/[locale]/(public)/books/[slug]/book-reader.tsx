"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import Image from "next/image";
import { BookOpen, ChevronLeft, ChevronRight, Layers, Lock, Sparkles, Star } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import { ArticleContent } from "@/components/articles/article-content";
import { BuyButton } from "@/components/marketplace/buy-button";
import { AmbientCover } from "@/components/shared/ambient-cover";
import { ReadAloudPlayer } from "@/components/reader/read-aloud-player";
import { Avatar, Badge, Button, Spinner } from "@/components/ui";
import { ErrorState } from "@/components/shared/error-state";
import { LoadingState } from "@/components/shared/loading-state";
import { formatCompact, formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CommentList } from "@/components/social/comment-list";
import { Card, CardContent } from "@/components/ui/card";
import { RecommendationsSection } from "@/components/shared/recommendations-section";
import { CoverWithLock } from "@/components/shared/cover-with-lock";
import { LibraryDownloadButton } from "@/components/library/library-download-button";
import { useAuth } from "@/hooks/use-auth";
import { ContributorCredits } from "@/components/collaboration/contributor-credits";

export interface BookReaderProps {
  slug: string;
  initialBook?: {
    id: string;
    slug: string;
    title: string;
    subtitle: string | null;
    description: string | null;
    coverImageUrl: string | null;
    access: string;
    priceCents: number;
    currencyCode: string;
    wordCount: number;
    viewCount: number;
    ratingAvg: number;
    ratingCount: number;
    language: string;
    author: { id: string; username: string; name: string | null; avatarUrl: string | null };
    category: { id: string; slug: string; name: string } | null;
  };
}

interface BookResponse {
  book: {
    id: string;
    slug: string;
    title: string;
    subtitle: string | null;
    description: string | null;
    coverImageUrl: string | null;
    access: string;
    priceCents: number;
    currencyCode: string;
    wordCount: number;
    viewCount: number;
    ratingAvg: number;
    ratingCount: number;
    language: string;
    author: { id: string; username: string; name: string | null; avatarUrl: string | null };
    category: { id: string; slug: string; name: string } | null;
  };
  chapters: Array<{
    id: string;
    slug: string;
    title: string;
    orderIndex: number;
    isFreePreview: boolean;
    wordCount: number;
    locked: boolean;
  }>;
  locked: boolean;
  accessReason: string;
  previewChapterCount: number;
  lockedChapterCount: number;
  priceCents: number;
  currencyCode: string;
}

interface ChapterResponse {
  chapter: { id: string; title: string; orderIndex: number; wordCount: number };
  content: unknown;
  contentText: string;
  locked: boolean;
  accessReason: string;
}

/**
 * Client-side book reader component.
 * Handles chapter navigation, loading, and user interactions.
 * Receives initial book data from server-side rendering for better performance.
 */
export function BookReader({ slug, initialBook }: BookReaderProps) {
  const locale = useLocale();
  const t = useTranslations();
  const { user } = useAuth();

  const [book, setBook] = useState<BookResponse | null>(
    initialBook
      ? {
          book: initialBook,
          chapters: [],
          locked: false,
          accessReason: "",
          previewChapterCount: 0,
          lockedChapterCount: 0,
          priceCents: initialBook.priceCents,
          currencyCode: initialBook.currencyCode,
        }
      : null,
  );
  const [bookError, setBookError] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [chapter, setChapter] = useState<ChapterResponse | null>(null);
  const [chapterLoading, setChapterLoading] = useState(false);
  const [chapterError, setChapterError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const loadBook = useCallback(async () => {
    setBookError(false);
    try {
      const data = await api.get<BookResponse>(`/books/${slug}`);
      setBook(data);
      const firstReadable = data.chapters.find((item) => !item.locked) ?? data.chapters[0];
      setActiveId((current) => current ?? firstReadable?.id ?? null);
    } catch {
      setBookError(true);
    }
  }, [slug]);

  useEffect(() => {
    if (!initialBook) {
      void loadBook();
    } else if (initialBook && !book?.chapters.length) {
      void loadBook();
    }
  }, [loadBook, initialBook, book?.chapters.length]);

  useEffect(() => {
    if (!activeId) return;
    let cancelled = false;
    setChapterLoading(true);
    setChapterError(null);

    void (async () => {
      try {
        const data = await api.get<ChapterResponse>(`/chapters/${activeId}`);
        if (!cancelled) setChapter(data);
      } catch (error) {
        if (!cancelled) {
          setChapterError(error instanceof ApiClientError ? error.message : "");
        }
      } finally {
        if (!cancelled) setChapterLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeId, reloadKey]);

  const activeIndex = useMemo(
    () => book?.chapters.findIndex((item) => item.id === activeId) ?? -1,
    [book, activeId],
  );

  if (bookError) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <ErrorState onRetry={() => void loadBook()} />
      </div>
    );
  }

  if (!book) return <LoadingState className="py-32" />;

  const { book: meta, chapters } = book;
  const previous = activeIndex > 0 ? chapters[activeIndex - 1] : null;
  const next =
    activeIndex >= 0 && activeIndex < chapters.length - 1 ? chapters[activeIndex + 1] : null;
  const authorHref = `/authors/${meta.author.username}`;
  const authorName = meta.author.name ?? meta.author.username;

  return (
    <div className="relative isolate min-h-dvh" data-ambient="true">
      <AmbientCover coverUrl={meta.coverImageUrl} scope="page" intensity="strong" />

      <div className="relative z-10">
        {/* Header */}
        <header className="ambient-rule border-b">
          <div className="mx-auto flex max-w-[1200px] flex-col gap-8 px-4 pb-14 pt-16 sm:px-6 md:flex-row">
            <div className="stage-in stage-1 relative h-72 w-48 shrink-0 overflow-hidden rounded-2xl border border-white/15 bg-secondary shadow-2xl">
              {meta.coverImageUrl ? (
                <Image
                  src={meta.coverImageUrl}
                  alt={meta.title}
                  fill
                  sizes="(max-width: 768px) 192px, 192px"
                  className="object-cover"
                />
              ) : (
                <div className="aurora flex h-full w-full flex-col items-center justify-center gap-3 p-4 text-center">
                  <BookOpen className="ink-text h-7 w-7" aria-hidden="true" />
                  <span className="font-serif text-sm font-semibold leading-tight">
                    {meta.title}
                  </span>
                </div>
              )}
              <span className="absolute inset-y-0 start-0 w-2 bg-gradient-to-b from-[hsl(var(--ink)/0.6)] to-[hsl(var(--scrim)/0.4)]" />
            </div>

            <div className="stage-in stage-2 min-w-0 flex-1 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {meta.category && (
                  <Link href={`/books?category=${meta.category.slug}`}>
                    <Badge className="bg-primary text-primary-foreground">
                      {meta.category.name}
                    </Badge>
                  </Link>
                )}
                {meta.access === "FREE" ? (
                  <Badge variant="success">{t("common.free")}</Badge>
                ) : (
                  <Badge className="gap-1 bg-[hsl(var(--amber))] text-[hsl(var(--warning-foreground))]">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    {meta.access === "PAID"
                      ? formatCurrency(meta.priceCents, meta.currencyCode, locale)
                      : t("common.subscribersOnly")}
                  </Badge>
                )}
                <Badge variant="outline" className="uppercase backdrop-blur-sm">
                  {meta.language}
                </Badge>
              </div>

              <h1 className="text-balance text-4xl font-bold leading-tight tracking-tight drop-shadow-sm sm:text-5xl">
                {meta.title}
              </h1>
              {meta.subtitle && (
                <p className="text-lg italic text-foreground/80">{meta.subtitle}</p>
              )}
              {meta.description && (
                <p className="max-w-2xl text-pretty leading-8 text-foreground/75">
                  {meta.description}
                </p>
              )}

              <div className="ambient-rule flex flex-wrap items-center gap-x-6 gap-y-3 border-t pt-5">
                <Link href={authorHref} className="group flex items-center gap-3">
                  <Avatar src={meta.author.avatarUrl} name={authorName} />
                  <div>
                    <p className="text-sm font-semibold group-hover:text-primary">{authorName}</p>
                    <p className="text-xs text-muted-foreground">@{meta.author.username}</p>
                  </div>
                </Link>
                <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                    {chapters.length}
                  </span>
                  <span className="tabular-nums">
                    {t("common.words", { count: meta.wordCount })}
                  </span>
                  <span className="tabular-nums">{formatCompact(meta.viewCount, locale)}</span>
                  {meta.ratingCount > 0 && (
                    <span className="amber-text inline-flex items-center gap-1 tabular-nums">
                      <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      {meta.ratingAvg.toFixed(1)}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Reader Grid */}
        <div className="mx-auto grid max-w-[1200px] gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <div className="glass-panel rounded-2xl border p-4">
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                {t("nav.chapters")}
              </h2>
              {chapters.length === 0 ? (
                <p className="text-xs text-muted-foreground">{t("books.noChapters")}</p>
              ) : (
                <ol className="no-scrollbar max-h-[60vh] space-y-1 overflow-y-auto pe-1">
                  {chapters.map((item, index) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => setActiveId(item.id)}
                        aria-current={item.id === activeId}
                        className={cn(
                          "flex w-full items-start gap-2 rounded-lg px-3 py-2.5 text-start text-sm transition-colors",
                          item.id === activeId
                            ? "bg-primary/15 font-semibold text-primary"
                            : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                        )}
                      >
                        <span className="mt-0.5 w-5 shrink-0 text-xs tabular-nums opacity-70">
                          {index + 1}
                        </span>
                        <span className="min-w-0 flex-1">{item.title}</span>
                        {item.locked && (
                          <Lock
                            className="amber-text mt-0.5 h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </aside>

          <section className="min-w-0 space-y-6">
            {book.locked && book.lockedChapterCount > 0 && (
              <div className="glass-panel-strong flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[hsl(var(--amber)/0.16)]">
                    <Sparkles className="amber-text h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">
                      {t("access.previewBanner", {
                        preview: book.previewChapterCount,
                        locked: book.lockedChapterCount,
                      })}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {t("access.previewHint", {
                        price: formatCurrency(book.priceCents, book.currencyCode, locale),
                      })}
                    </p>
                  </div>
                </div>
                <BuyButton
                  targetType="BOOK"
                  targetId={meta.id}
                  targetSlug={meta.slug}
                  priceCents={book.priceCents}
                  currencyCode={book.currencyCode}
                  access={meta.access as "FREE" | "PAID" | "SUBSCRIBERS"}
                />
              </div>
            )}

            {!book.locked && user && (
              <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4">
                <p className="text-sm font-medium">{t("library.ownedHint")}</p>
                <LibraryDownloadButton targetType="BOOK" targetId={meta.id} />
              </div>
            )}

            {chapters.length === 0 ? (
              <Card>
                <CardContent className="flex flex-col items-center gap-3 p-14 text-center">
                  <BookOpen className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
                  <p className="text-sm text-muted-foreground">{t("books.noChapters")}</p>
                  <Link
                    href={`/authors/${meta.author.username}?tab=books`}
                    className="text-sm font-medium text-primary hover:underline"
                  >
                    {t("common.viewAll")}
                  </Link>
                </CardContent>
              </Card>
            ) : chapterLoading ? (
              <LoadingState />
            ) : chapterError !== null ? (
              <ErrorState
                description={chapterError || t("errors.generic")}
                onRetry={() => setReloadKey((value) => value + 1)}
              />
            ) : chapter ? (
              <div className="glass-panel-strong rounded-2xl border p-6 sm:p-9">
                <h2 className="mb-6 text-balance text-3xl font-bold tracking-tight">
                  {chapter.chapter.title}
                </h2>

                {chapter.locked ? (
                  <div className="space-y-5 py-6 text-center">
                    <CoverWithLock
                      coverUrl={meta.coverImageUrl}
                      title={meta.title}
                      type="BOOK"
                      locked
                      size="lg"
                      className="mx-auto"
                    />
                    <p className="text-pretty leading-8 text-muted-foreground">
                      {chapter.contentText}
                    </p>
                    <p className="text-sm font-semibold">
                      {chapter.accessReason === "subscription_required"
                        ? t("common.subscribersOnly")
                        : formatCurrency(book.priceCents, book.currencyCode, locale)}
                    </p>
                    {chapter.accessReason === "free_preview" && (
                      <p className="text-xs text-muted-foreground">{t("access.freePreviewHint")}</p>
                    )}
                    <BuyButton
                      targetType="BOOK"
                      targetId={meta.id}
                      targetSlug={meta.slug}
                      priceCents={book.priceCents}
                      currencyCode={book.currencyCode}
                      access={meta.access as "FREE" | "PAID" | "SUBSCRIBERS"}
                      className="mx-auto"
                    />
                  </div>
                ) : (
                  <>
                    <ReadAloudPlayer
                      text={chapter.contentText}
                      lang={locale}
                      title={chapter.chapter.title}
                      className="mb-8"
                    />
                    <ArticleContent content={chapter.content} dropCap />
                  </>
                )}

                <nav className="ambient-rule mt-12 flex items-center justify-between gap-3 border-t pt-6">
                  <Button
                    variant="outline"
                    disabled={!previous}
                    onClick={() => previous && setActiveId(previous.id)}
                  >
                    <ChevronLeft className="me-1.5 h-4 w-4 rtl:rotate-180" aria-hidden="true" />
                    {t("common.previous")}
                  </Button>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {activeIndex + 1} / {chapters.length}
                  </span>
                  <Button disabled={!next} onClick={() => next && setActiveId(next.id)}>
                    {t("common.next")}
                    <ChevronRight className="ms-1.5 h-4 w-4 rtl:rotate-180" aria-hidden="true" />
                  </Button>
                </nav>
              </div>
            ) : (
              <div className="glass-panel flex flex-col items-center gap-3 rounded-2xl border p-14 text-center">
                <Spinner size="lg" />
                <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
              </div>
            )}
          </section>
        </div>
        <div className="mx-auto max-w-3xl px-4 pb-10 sm:px-6">
          <ContributorCredits targetType="BOOK" targetId={meta.id} />
        </div>
        <section className="mx-auto max-w-3xl px-4 pb-16 sm:px-6">
          <div className="glass-panel rounded-2xl border p-6">
            <CommentList targetType="BOOK" targetId={meta.id} />
          </div>
        </section>
        {!chapter?.locked && (
          <RecommendationsSection type="book" contentId={meta.id} locale={locale} />
        )}
      </div>
    </div>
  );
}
