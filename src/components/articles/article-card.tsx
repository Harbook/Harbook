import { Clock, Eye, Lock, MessageSquare, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Avatar, Badge } from "@/components/ui";
import { cn, truncate } from "@/lib/utils";
import { formatCompact, formatCurrency, formatRelativeTime } from "@/lib/format";

export interface ArticleCardData {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  coverImageUrl: string | null;
  access: string;
  priceCents: number;
  currencyCode: string;
  readingMinutes: number;
  viewCount: number;
  commentCount: number;
  publishedAt: string | null;
  author: { id: string; username: string; name: string | null; avatarUrl: string | null };
  category: { id: string; slug: string; name: string } | null;
  tags: Array<{ id: string; slug: string; name: string }>;
}

export interface ArticleCardProps {
  article: ArticleCardData;
  locale: string;
  variant?: "default" | "feature" | "compact";
  className?: string;
}

export function ArticleCard({ article, locale, variant = "default", className }: ArticleCardProps) {
  const t = useTranslations("common");
  const isFeature = variant === "feature";
  const isCompact = variant === "compact";
  const paid = article.access !== "FREE";

  return (
    <article
      className={cn(
        "ink-card ink-card-hover grain group flex flex-col",
        isFeature && "sm:flex-row",
        className,
      )}
    >
      <Link
        href={`/articles/${article.slug}`}
        className={cn(
          "relative block overflow-hidden bg-secondary",
          isFeature ? "sm:w-2/5" : "",
          isCompact ? "h-28" : isFeature ? "h-44 sm:h-auto" : "h-44",
        )}
        aria-hidden="true"
        tabIndex={-1}
      >
        {article.coverImageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={article.coverImageUrl}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.06]"
          />
        ) : (
          <div className="aurora flex h-full w-full items-center justify-center">
            <span className="px-4 text-center font-serif text-2xl font-semibold leading-tight text-foreground/70">
              {truncate(article.title, 46)}
            </span>
          </div>
        )}

        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[hsl(var(--scrim)/0.55)] to-transparent" />

        {article.category && (
          <span className="absolute start-3 top-3 rounded-full bg-[hsl(var(--background)/0.92)] px-2.5 py-1 text-[11px] font-semibold text-foreground backdrop-blur">
            {article.category.name}
          </span>
        )}

        {paid && (
          <span className="absolute end-3 top-3 inline-flex items-center gap-1 rounded-full bg-[hsl(var(--amber))] px-2.5 py-1 text-[11px] font-bold text-[hsl(var(--warning-foreground))]">
            <Lock className="h-3 w-3" aria-hidden="true" />
            {article.access === "PAID"
              ? formatCurrency(article.priceCents, article.currencyCode, locale)
              : t("subscribersOnly")}
          </span>
        )}
      </Link>

      <div className={cn("flex flex-1 flex-col gap-3 p-5", isFeature && "sm:p-6")}>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {article.tags.slice(0, 2).map((tag) => (
            <Badge
              key={tag.id}
              variant="outline"
              className="border-[hsl(var(--teal)/0.4)] text-[11px]"
            >
              #{tag.name}
            </Badge>
          ))}
          {article.tags.length === 0 && !isCompact && (
            <span className="teal-text inline-flex items-center gap-1">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {t("published")}
            </span>
          )}
        </div>

        <h3
          className={cn(
            "font-semibold leading-snug tracking-tight",
            isFeature ? "text-2xl" : "text-lg",
          )}
        >
          <Link href={`/articles/${article.slug}`} className="transition-colors hover:text-primary">
            {article.title}
          </Link>
        </h3>

        {!isCompact && article.excerpt && (
          <p className="text-pretty text-sm leading-7 text-muted-foreground">
            {truncate(article.excerpt, isFeature ? 220 : 130)}
          </p>
        )}

        <div className="mt-auto space-y-3 pt-2">
          <div className="rule-line h-px w-full opacity-60" />

          <div className="flex items-center justify-between gap-3">
            <Link
              href={`/articles?authorId=${article.author.id}`}
              className="flex min-w-0 items-center gap-2"
            >
              <Avatar
                src={article.author.avatarUrl}
                name={article.author.name ?? article.author.username}
                size="sm"
              />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">
                  {article.author.name ?? article.author.username}
                </span>
                {article.publishedAt && (
                  <span className="block text-[11px] text-muted-foreground">
                    {formatRelativeTime(article.publishedAt, locale)}
                  </span>
                )}
              </span>
            </Link>

            <div className="flex shrink-0 items-center gap-3 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                {t("minRead", { minutes: article.readingMinutes })}
              </span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                {formatCompact(article.viewCount, locale)}
              </span>
              {article.commentCount > 0 && (
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  {formatCompact(article.commentCount, locale)}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
