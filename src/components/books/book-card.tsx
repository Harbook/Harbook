import { BookOpen, Eye, Layers, Lock, Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { cn, truncate } from "@/lib/utils";
import { formatCompact, formatCurrency } from "@/lib/format";
import { Avatar } from "../ui/avatar";
import { Badge } from "../ui/badge";

export interface BookCardData {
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
  chapterCount: number;
  language: string;
  author: { id: string; username: string; name: string | null; avatarUrl: string | null };
  category: { id: string; slug: string; name: string } | null;
}

export interface BookCardProps {
  book: BookCardData;
  locale: string;
  className?: string;
}

export function BookCard({ book, locale, className }: BookCardProps) {
  const t = useTranslations("common");
  const paid = book.access !== "FREE";

  return (
    <article className={cn("ink-card ink-card-hover grain group flex gap-4 p-4", className)}>
      <Link
        href={`/books/${book.slug}`}
        className="relative block h-40 w-28 shrink-0 overflow-hidden rounded-lg bg-secondary shadow-md"
        aria-hidden="true"
        tabIndex={-1}
      >
        {book.coverImageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={book.coverImageUrl}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.07]"
          />
        ) : (
          <div className="aurora flex h-full w-full flex-col items-center justify-center gap-2 p-2 text-center">
            <BookOpen className="ink-text h-5 w-5" aria-hidden="true" />
            <span className="font-serif text-[13px] font-semibold leading-tight text-foreground/75">
              {truncate(book.title, 40)}
            </span>
          </div>
        )}
        <span className="absolute inset-y-0 start-0 w-1.5 bg-gradient-to-b from-[hsl(var(--ink)/0.55)] to-[hsl(var(--scrim)/0.35)]" />
      </Link>

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {book.category && (
            <Badge variant="secondary" className="text-[11px]">
              {book.category.name}
            </Badge>
          )}
          {paid ? (
            <Badge className="gap-1 bg-[hsl(var(--amber))] text-[11px] text-[hsl(var(--warning-foreground))]">
              <Lock className="h-3 w-3" aria-hidden="true" />
              {book.access === "PAID"
                ? formatCurrency(book.priceCents, book.currencyCode, locale)
                : t("subscribersOnly")}
            </Badge>
          ) : (
            <Badge variant="success" className="text-[11px]">
              {t("free")}
            </Badge>
          )}
        </div>

        <h3 className="text-lg font-semibold leading-snug tracking-tight">
          <Link href={`/books/${book.slug}`} className="transition-colors hover:text-primary">
            {book.title}
          </Link>
        </h3>

        {book.subtitle && (
          <p className="text-sm italic text-muted-foreground">{truncate(book.subtitle, 90)}</p>
        )}

        {book.description && (
          <p className="text-pretty text-sm leading-6 text-muted-foreground">
            {truncate(book.description, 140)}
          </p>
        )}

        <div className="mt-auto space-y-2 pt-1">
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              {book.chapterCount}
            </span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              {formatCompact(book.viewCount, locale)}
            </span>
            {book.ratingCount > 0 && (
              <span className="amber-text inline-flex items-center gap-1 tabular-nums">
                <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                {book.ratingAvg.toFixed(1)}
              </span>
            )}
            <span className="uppercase">{book.language}</span>
          </div>

          <Link
            href={`/books?authorId=${book.author.id}`}
            className="flex items-center gap-2 text-sm"
          >
            <Avatar
              src={book.author.avatarUrl}
              name={book.author.name ?? book.author.username}
              size="sm"
            />
            <span className="truncate font-medium">{book.author.name ?? book.author.username}</span>
          </Link>
        </div>
      </div>
    </article>
  );
}
