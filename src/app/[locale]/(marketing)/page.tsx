import type { Metadata } from "next";
import { cookies } from "next/headers";
import {
  ArrowRight,
  BadgeDollarSign,
  BookOpen,
  Feather,
  FileDown,
  Globe,
  Layers,
  Library,
  Quote,
  Sparkles,
  Wallet,
} from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { listArticles, listBooks } from "@/server/content/content.service";
import { getBranding } from "@/server/branding/branding.service";
import { buildPageMetadata } from "@/server/seo/metadata";
import { SiteJsonLd } from "@/components/seo/site-jsonld";
import { ArticleCard } from "@/components/articles/article-card";
import { BookCard } from "@/components/books/book-card";
// import { Badge } from "@/components/ui";
import { Badge } from "@/components/ui/badge";

const CAPABILITIES = [
  {
    icon: Feather,
    tone: "ink",
    titleKey: "nav.editor",
    bodyKey: "editor.placeholder",
    needsCount: false,
  },
  {
    icon: BookOpen,
    tone: "teal",
    titleKey: "nav.books",
    bodyKey: "profile.publishedBooks",
    needsCount: true,
  },
  {
    icon: BadgeDollarSign,
    tone: "amber",
    titleKey: "nav.marketplace",
    bodyKey: "planFeatures.sellOnMarketplace",
    needsCount: false,
  },
  {
    icon: Wallet,
    tone: "vermillion",
    titleKey: "nav.wallet",
    bodyKey: "planLimits.platformFeeBps",
    needsCount: false,
  },
  {
    icon: Sparkles,
    tone: "violet",
    titleKey: "planFeatures.aiSuggest",
    bodyKey: "planFeatures.aiCover",
    needsCount: false,
  },
  {
    icon: FileDown,
    tone: "lime",
    titleKey: "planFeatures.exportPdf",
    bodyKey: "planFeatures.exportEpub",
    needsCount: false,
  },
] as const;

const TONE: Record<string, string> = {
  ink: "text-[hsl(var(--ink))] bg-[hsl(var(--ink)/0.12)]",
  teal: "text-[hsl(var(--teal))] bg-[hsl(var(--teal)/0.12)]",
  amber: "text-[hsl(var(--amber))] bg-[hsl(var(--amber)/0.16)]",
  vermillion: "text-[hsl(var(--vermillion))] bg-[hsl(var(--vermillion)/0.12)]",
  violet: "text-[hsl(var(--violet))] bg-[hsl(var(--violet)/0.12)]",
  lime: "text-[hsl(var(--lime))] bg-[hsl(var(--lime)/0.14)]",
};

/** Empty page shape used when the database is unreachable. */
function emptyPage<T>(pageSize: number) {
  return {
    items: [] as T[],
    meta: {
      page: 1,
      pageSize,
      total: 0,
      totalPages: 1,
      hasNext: false,
      hasPrev: false,
    },
  };
}

/**
 * CHANGE (seo): the home page had NO metadata at all — it inherited the bare
 * brand title and the short tagline as its description, with no canonical and
 * no hreflang. Now it ships a brand-first absolute title, a real marketing
 * description per locale, locale-aware canonical + en/ar/x-default alternates,
 * and the WebSite/Organization JSON-LD Google reads to pick the SITE NAME
 * (currently "Vercel" because no WebSite data existed anywhere).
 * No `images` declared on purpose — the generated opengraph-image /
 * twitter-image files at the [locale] segment keep supplying the social card.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const branding = await getBranding();
  const t = await getTranslations({ locale });

  return buildPageMetadata({
    locale,
    title: `${branding.appName} — ${t("common.tagline")}`,
    description: t("seo.homeDescription", {
      defaultValue:
        "Harbook is a global publishing platform where authors and creators publish, discover, read, and sell articles and books — in any language.",
    }),
    path: "",
    absoluteTitle: true,
  });
}

export default async function LandingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations();
  const branding = await getBranding();
  const store = await cookies();
  const token = store.get(ACCESS_TOKEN_COOKIE)?.value;
  const session = token ? await verifyAccessToken(token) : null;

  const viewer = { userId: session?.sub ?? null, permissions: [] };
  const query = { page: 1, pageSize: 4, sort: "recent" as const, order: "desc" as const };

  // Resilient: a sleeping/unreachable database must not 500 the landing page.
  type ArticlesResult = Awaited<ReturnType<typeof listArticles>>;
  type BooksResult = Awaited<ReturnType<typeof listBooks>>;

  let articles: ArticlesResult;
  let books: BooksResult;

  try {
    [articles, books] = await Promise.all([
      listArticles(query, viewer),
      listBooks({ ...query, pageSize: 3 }, viewer),
    ]);
  } catch {
    articles = emptyPage<Awaited<ReturnType<typeof listArticles>>["items"][number]>(
      4,
    ) as ArticlesResult;
    books = emptyPage<Awaited<ReturnType<typeof listBooks>>["items"][number]>(3) as BooksResult;
  }

  const totalWorks = articles.meta.total + books.meta.total;
  const primaryHref = session ? "/editor" : "/register";

  const stats = [
    { value: totalWorks, label: t("publications.works"), tone: "ink-text" },
    { value: books.meta.total, label: t("nav.books"), tone: "teal-text" },
    { value: articles.meta.total, label: t("nav.articles"), tone: "amber-text" },
  ];

  return (
    <div className="overflow-hidden">
      {/* CHANGE (seo): site-name structured data must live on the home page. */}
      <SiteJsonLd />

      {/* ---------------- Hero ---------------- */}
      <section className="relative isolate">
        <div className="aurora absolute inset-0 -z-10" aria-hidden="true" />
        <div
          className="drift-slow absolute -start-24 top-10 -z-10 h-80 w-80 rounded-full bg-[hsl(var(--amber)/0.22)] blur-3xl"
          aria-hidden="true"
        />
        <div
          className="drift-slower absolute -end-20 bottom-0 -z-10 h-96 w-96 rounded-full bg-[hsl(var(--teal)/0.2)] blur-3xl"
          aria-hidden="true"
        />
        <div className="grain absolute inset-0 -z-10" aria-hidden="true" />

        <div className="mx-auto grid max-w-[1400px] items-center gap-14 px-4 pb-24 pt-28 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:pt-36">
          <div className="space-y-8">
            {/* CHANGE (seo): the brand name is now VISIBLE on the home page —
                Google corroborates structured data with real on-page content. */}
            <Badge
              variant="outline"
              className="stage-in stage-1 gap-2 border-[hsl(var(--ink)/0.35)] bg-card/70 px-3 py-1.5 text-xs backdrop-blur"
            >
              <Globe className="teal-text h-3.5 w-3.5" aria-hidden="true" />
              <span className="font-semibold">{branding.appName}</span>
              <span aria-hidden="true">·</span>
              {t("common.tagline")}
            </Badge>

            <h1 className="stage-in stage-2 text-balance text-5xl font-bold leading-[1.05] tracking-tight sm:text-6xl lg:text-7xl">
              <span className="block">{t("nav.publish")}</span>
              <span className="block bg-gradient-to-r from-[hsl(var(--ink))] via-[hsl(var(--vermillion))] to-[hsl(var(--amber))] bg-clip-text text-transparent">
                {t("nav.articles")} · {t("nav.books")}
              </span>
            </h1>

            <p className="stage-in stage-3 max-w-xl text-pretty text-lg leading-8 text-muted-foreground">
              {t("auth.registerSubtitle")} {t("settings.subtitle")}
            </p>

            <div className="stage-in stage-4 flex flex-wrap items-center gap-3">
              <Link
                href={primaryHref}
                className="group inline-flex h-12 items-center gap-2 rounded-lg bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-lg shadow-[hsl(var(--ink)/0.25)] transition-transform hover:-translate-y-0.5"
              >
                <Feather className="h-4 w-4" aria-hidden="true" />
                {session ? t("nav.newDraft") : t("nav.register")}
                <ArrowRight
                  className="h-4 w-4 transition-transform group-hover:translate-x-1 rtl:rotate-180"
                  aria-hidden="true"
                />
              </Link>
              <Link
                href="/explore"
                className="inline-flex h-12 items-center gap-2 rounded-lg border bg-card/70 px-6 text-sm font-semibold backdrop-blur transition-colors hover:border-[hsl(var(--ink)/0.5)]"
              >
                <Library className="teal-text h-4 w-4" aria-hidden="true" />
                {t("nav.explore")}
              </Link>
            </div>

            <dl className="stage-in stage-5 grid max-w-lg grid-cols-3 gap-4 border-t pt-6">
              {stats.map((stat) => (
                <div key={stat.label}>
                  <dt className="text-xs uppercase tracking-widest text-muted-foreground">
                    {stat.label}
                  </dt>
                  <dd className={`text-3xl font-bold tabular-nums ${stat.tone ?? ""}`}>
                    {stat.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Manuscript mock — real product surface, drawn in CSS */}
          <div className="stage-in stage-3 relative">
            <div className="parallax-slow ink-card grain relative rotate-[-1.4deg] p-5 shadow-2xl">
              <div className="flex items-center gap-1.5 border-b pb-3">
                {["ink", "vermillion", "amber", "teal"].map((tone) => (
                  <span
                    key={tone}
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ background: `hsl(var(--${tone}))` }}
                    aria-hidden="true"
                  />
                ))}
                <span className="ms-2 truncate text-xs font-medium text-muted-foreground">
                  {t("editor.drafts")} · {t("editor.autosaveSaved", { time: "" }).trim()}
                </span>
              </div>

              <div className="space-y-3 py-5">
                <div className="h-7 w-3/4 rounded bg-gradient-to-r from-[hsl(var(--ink)/0.85)] to-[hsl(var(--ink)/0.35)]" />
                <div className="space-y-2">
                  {[100, 96, 88, 92, 70].map((width, index) => (
                    <div
                      key={index}
                      className="h-2.5 rounded-full bg-muted-foreground/25"
                      style={{ width: `${width}%` }}
                    />
                  ))}
                </div>
                <blockquote className="border-s-4 border-[hsl(var(--amber))] bg-[hsl(var(--amber)/0.08)] px-3 py-2 text-sm italic">
                  <Quote className="amber-text me-1 inline h-3.5 w-3.5" aria-hidden="true" />
                  {t("common.tagline")}
                </blockquote>
                <div className="space-y-2">
                  {[94, 82].map((width, index) => (
                    <div
                      key={index}
                      className="h-2.5 rounded-full bg-muted-foreground/25"
                      style={{ width: `${width}%` }}
                    />
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-[11px] text-muted-foreground">
                <Badge variant="secondary" className="gap-1 text-[10px]">
                  <Layers className="h-3 w-3" aria-hidden="true" />
                  {t("editor.versionHistory")}
                </Badge>
                <Badge variant="success" className="text-[10px]">
                  {t("common.saved")}
                </Badge>
                <span className="ms-auto tabular-nums">{t("common.words", { count: 1284 })}</span>
              </div>
            </div>

            <div className="ink-card absolute -bottom-8 -end-2 hidden w-52 rotate-[2.5deg] gap-3 p-4 sm:flex">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[hsl(var(--teal)/0.15)]">
                <Wallet className="teal-text h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  {t("nav.earnings")}
                </p>
                <p className="text-lg font-bold tabular-nums">$1,284.50</p>
              </div>
            </div>
          </div>
        </div>

        <div className="rule-line h-px w-full" aria-hidden="true" />
      </section>

      {/* ---------------- Capabilities ---------------- */}
      <section className="mx-auto max-w-[1400px] px-4 py-24 sm:px-6">
        <div className="reveal-on-scroll mb-12 max-w-2xl space-y-3">
          <h2 className="text-balance text-3xl font-bold tracking-tight sm:text-4xl">
            {t("navGroups.content")} · {t("navGroups.monetization")}
          </h2>
          <p className="text-pretty leading-8 text-muted-foreground">{t("settings.subtitle")}</p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {CAPABILITIES.map(({ icon: Icon, tone, titleKey, bodyKey, needsCount }) => (
            <article
              key={titleKey}
              className="ink-card ink-card-hover grain reveal-on-scroll space-y-4 p-6"
            >
              <span
                className={`flex h-11 w-11 items-center justify-center rounded-xl ${TONE[tone]}`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="text-lg font-semibold tracking-tight">{t(titleKey)}</h3>
              <p className="text-sm leading-7 text-muted-foreground">
                {needsCount ? t(bodyKey, { count: books.meta.total }) : t(bodyKey)}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* ---------------- Live articles ---------------- */}
      <section className="relative border-y bg-secondary/30 py-24">
        <div className="grain pointer-events-none absolute inset-0" aria-hidden="true" />
        <div className="relative mx-auto max-w-[1400px] px-4 sm:px-6">
          <div className="reveal-on-scroll mb-10 flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-2">
              <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">{t("nav.articles")}</h2>
              <p className="text-sm text-muted-foreground">{t("common.viewAll")}</p>
            </div>
            <Link
              href="/articles"
              className="group inline-flex items-center gap-1.5 text-sm font-semibold text-primary"
            >
              {t("common.viewAll")}
              <ArrowRight
                className="h-4 w-4 transition-transform group-hover:translate-x-1 rtl:rotate-180"
                aria-hidden="true"
              />
            </Link>
          </div>

          {articles.items.length > 0 ? (
            <div className="grid gap-6 lg:grid-cols-2">
              {articles.items.slice(0, 2).map((article) => (
                <ArticleCard
                  key={article.id}
                  article={article}
                  locale={locale}
                  variant="feature"
                  className="reveal-on-scroll"
                />
              ))}
              {articles.items.slice(2, 4).map((article) => (
                <ArticleCard
                  key={article.id}
                  article={article}
                  locale={locale}
                  className="reveal-on-scroll"
                />
              ))}
            </div>
          ) : (
            <div className="ink-card reveal-on-scroll flex flex-col items-center gap-4 p-14 text-center">
              <Feather className="ink-text h-8 w-8" aria-hidden="true" />
              <h3 className="text-xl font-semibold">{t("editor.emptyDrafts")}</h3>
              <p className="max-w-md text-sm leading-7 text-muted-foreground">
                {t("editor.emptyDraftsDesc")}
              </p>
              <Link
                href={primaryHref}
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground"
              >
                {t("nav.newDraft")}
                <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* ---------------- Live books ---------------- */}
      <section className="mx-auto max-w-[1400px] px-4 py-24 sm:px-6">
        <div className="reveal-on-scroll mb-10 flex flex-wrap items-end justify-between gap-4">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">{t("nav.books")}</h2>
          <Link
            href="/books"
            className="group inline-flex items-center gap-1.5 text-sm font-semibold text-primary"
          >
            {t("common.viewAll")}
            <ArrowRight
              className="h-4 w-4 transition-transform group-hover:translate-x-1 rtl:rotate-180"
              aria-hidden="true"
            />
          </Link>
        </div>

        {books.items.length > 0 ? (
          <div className="grid gap-5 lg:grid-cols-3">
            {books.items.map((book) => (
              <BookCard key={book.id} book={book} locale={locale} className="reveal-on-scroll" />
            ))}
          </div>
        ) : (
          <div className="ink-card reveal-on-scroll flex flex-col items-center gap-4 p-14 text-center">
            <BookOpen className="teal-text h-8 w-8" aria-hidden="true" />
            <h3 className="text-xl font-semibold">{t("editor.emptyDrafts")}</h3>
            <p className="max-w-md text-sm leading-7 text-muted-foreground">
              {t("editor.emptyDraftsDesc")}
            </p>
            <Link
              href={primaryHref}
              className="inline-flex h-11 items-center gap-2 rounded-lg border px-5 text-sm font-semibold"
            >
              {t("nav.newDraft")}
            </Link>
          </div>
        )}
      </section>

      {/* ---------------- Closing ---------------- */}
      <section className="relative isolate overflow-hidden border-t">
        <div className="aurora absolute inset-0 -z-10 opacity-80" aria-hidden="true" />
        <div className="grain absolute inset-0 -z-10" aria-hidden="true" />
        <div className="mx-auto max-w-3xl px-4 py-28 text-center sm:px-6">
          <h2 className="reveal-on-scroll text-balance text-4xl font-bold tracking-tight sm:text-5xl">
            {t("auth.registerTitle")}
          </h2>
          <p className="reveal-on-scroll mx-auto mt-5 max-w-xl text-pretty leading-8 text-muted-foreground">
            {t("auth.registerSubtitle")}
          </p>
          <div className="reveal-on-scroll mt-9 flex flex-wrap justify-center gap-3">
            <Link
              href={primaryHref}
              className="inline-flex h-12 items-center gap-2 rounded-lg bg-primary px-7 text-sm font-semibold text-primary-foreground shadow-lg shadow-[hsl(var(--ink)/0.25)] transition-transform hover:-translate-y-0.5"
            >
              <Feather className="h-4 w-4" aria-hidden="true" />
              {session ? t("nav.newDraft") : t("nav.register")}
            </Link>
            <Link
              href="/articles"
              className="inline-flex h-12 items-center gap-2 rounded-lg border bg-card/70 px-7 text-sm font-semibold backdrop-blur"
            >
              {t("nav.articles")}
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
