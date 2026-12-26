import { getBranding } from "@/server/branding/branding.service";
import { SITE_URL, absoluteUrl } from "@/config/site";

/**
 * CHANGE (seo-7): per-content structured data.
 *
 * The home page carries WebSite + Organization (site identity). This component
 * carries the ENTITY of each page so Google understands what it is looking at:
 *  - Article / Book / SocialMediaPosting → headline, byline, dates, media
 *  - ProfilePage + Person              → the author as a real entity
 *  - Product + Offer                   → price, currency, availability
 *  - BreadcrumbList                    → replaces the raw URL line in results
 *
 * Everything is branding-driven, absolute-URL based, and "<"-escaped so
 * user-authored strings can never break out of the script tag.
 */

export interface BreadcrumbItem {
  name: string;
  /** Locale-free path, e.g. "/articles" */
  path: string;
}

interface BaseProps {
  locale: string;
  /** Locale-free path of THIS page, e.g. `/articles/${slug}` */
  path: string;
  breadcrumb?: BreadcrumbItem[];
}

export type ContentJsonLdProps = BaseProps &
  (
    | {
        kind: "article";
        title: string;
        description?: string | null;
        image?: string | null;
        publishedAt?: string | null;
        modifiedAt?: string | null;
        authorName: string;
        authorUsername: string;
        wordCount?: number;
        section?: string | null;
        keywords?: string[];
      }
    | {
        kind: "book";
        title: string;
        subtitle?: string | null;
        description?: string | null;
        image?: string | null;
        authorName: string;
        authorUsername: string;
        language?: string | null;
        isbn?: string | null;
        pageCount?: number | null;
        publishedAt?: string | null;
        modifiedAt?: string | null;
        ratingAvg?: number;
        ratingCount?: number;
        access?: "FREE" | "PAID" | "SUBSCRIBERS";
        priceCents?: number;
        currencyCode?: string;
      }
    | {
        kind: "profile";
        name: string;
        username: string;
        bio?: string | null;
        avatar?: string | null;
        memberSince?: string | null;
        stats?: {
          followers: number;
          posts: number;
          articles: number;
          books: number;
          likes: number;
        };
      }
    | {
        kind: "product";
        title: string;
        description?: string | null;
        image?: string | null;
        priceCents: number;
        currencyCode: string;
        sellerName: string;
        sellerUsername: string;
        ratingAvg?: number;
        ratingCount?: number;
        available: boolean;
      }
    | {
        kind: "post";
        body: string;
        authorName: string;
        authorUsername: string;
        publishedAt: string;
        image?: string | null;
        likeCount?: number;
        commentCount?: number;
        shareCount?: number;
      }
  );

const inLanguage = (locale: string) => (locale === "ar" ? "ar" : "en");

function counter(count: number, action: string) {
  return {
    "@type": "InteractionCounter",
    interactionType: `https://schema.org/${action}`,
    userInteractionCount: count,
  };
}

function rating(avg?: number, count?: number) {
  if (!count || count <= 0 || !avg || avg <= 0) return {};
  return {
    aggregateRating: {
      "@type": "AggregateRating",
      ratingValue: Number(avg.toFixed(2)),
      ratingCount: count,
      bestRating: 5,
      worstRating: 1,
    },
  };
}

export async function ContentJsonLd(props: ContentJsonLdProps) {
  const branding = await getBranding();
  const pageUrl = absoluteUrl(`/${props.locale}${props.path}`);
  const authorUrl = (username: string) =>
    absoluteUrl(`/${props.locale}/authors/${username}`);

  /**
   * CHANGE (seo-7 fix): the publisher used to be a bare { "@id" } pointer to
   * the Organization node declared on the HOME page. Google parses structured
   * data per page, so that reference was dangling on every detail page.
   * It is now a self-contained Organization node (same @id, plus name/url/logo)
   * so Article/Book/Post always carry a resolvable publisher — and the branding
   * lookup is actually consumed instead of being dead weight.
   * Raster logo on purpose: Google's logo formats are raster-first.
   */
  const publisher = {
    "@type": "Organization",
    "@id": `${SITE_URL}/#organization`,
    name: branding.appName,
    url: `${SITE_URL}/`,
    logo: {
      "@type": "ImageObject",
      url: absoluteUrl("/Harbook.png"),
    },
  };

  const lang = inLanguage(props.locale);
  const graph: Record<string, unknown>[] = [];

  if (props.kind === "article") {
    graph.push({
      "@type": "Article",
      "@id": `${pageUrl}#article`,
      mainEntityOfPage: { "@type": "WebPage", "@id": pageUrl },
      headline: props.title.slice(0, 110),
      ...(props.description ? { description: props.description } : {}),
      ...(props.image ? { image: [absoluteUrl(props.image)] } : {}),
      ...(props.publishedAt ? { datePublished: props.publishedAt } : {}),
      ...(props.modifiedAt ? { dateModified: props.modifiedAt } : {}),
      author: {
        "@type": "Person",
        name: props.authorName,
        url: authorUrl(props.authorUsername),
      },
      publisher,
      inLanguage: lang,
      ...(props.wordCount ? { wordCount: props.wordCount } : {}),
      ...(props.section ? { articleSection: props.section } : {}),
      ...(props.keywords && props.keywords.length > 0
        ? { keywords: props.keywords.join(", ") }
        : {}),
      isAccessibleForFree: true,
    });
  }

  if (props.kind === "book") {
    const offers =
      props.access === "PAID" && props.priceCents && props.priceCents > 0
        ? {
            offers: {
              "@type": "Offer",
              url: pageUrl,
              price: (props.priceCents / 100).toFixed(2),
              priceCurrency: props.currencyCode || "USD",
              availability: "https://schema.org/InStock",
            },
          }
        : { isAccessibleForFree: props.access === "FREE" };

    graph.push({
      "@type": "Book",
      "@id": `${pageUrl}#book`,
      url: pageUrl,
      name: props.title,
      ...(props.subtitle ? { alternateName: props.subtitle } : {}),
      ...(props.description ? { description: props.description } : {}),
      ...(props.image ? { image: [absoluteUrl(props.image)] } : {}),
      author: {
        "@type": "Person",
        name: props.authorName,
        url: authorUrl(props.authorUsername),
      },
      publisher,
      inLanguage: props.language || lang,
      ...(props.isbn ? { isbn: props.isbn } : {}),
      ...(props.pageCount ? { numberOfPages: props.pageCount } : {}),
      ...(props.publishedAt ? { datePublished: props.publishedAt } : {}),
      ...(props.modifiedAt ? { dateModified: props.modifiedAt } : {}),
      ...rating(props.ratingAvg, props.ratingCount),
      ...offers,
    });
  }

  if (props.kind === "profile") {
    const person: Record<string, unknown> = {
      "@type": "Person",
      "@id": `${pageUrl}#person`,
      name: props.name,
      alternateName: props.username,
      url: pageUrl,
      ...(props.bio ? { description: props.bio } : {}),
      ...(props.avatar ? { image: absoluteUrl(props.avatar) } : {}),
      ...(props.memberSince ? { dateCreated: props.memberSince } : {}),
    };
    if (props.stats) {
      person.interactionStatistic = [
        counter(props.stats.followers, "FollowAction"),
        counter(props.stats.posts, "WriteAction"),
        counter(props.stats.likes, "LikeAction"),
      ];
    }
    graph.push({
      "@type": "ProfilePage",
      "@id": pageUrl,
      url: pageUrl,
      name: props.name,
      inLanguage: lang,
      mainEntity: person,
      isPartOf: { "@id": `${SITE_URL}/#website` },
    });
  }

  if (props.kind === "product") {
    graph.push({
      "@type": "Product",
      "@id": `${pageUrl}#product`,
      url: pageUrl,
      name: props.title,
      ...(props.description ? { description: props.description } : {}),
      ...(props.image ? { image: [absoluteUrl(props.image)] } : {}),
      brand: { "@type": "Brand", name: props.sellerName },
      ...rating(props.ratingAvg, props.ratingCount),
      offers: {
        "@type": "Offer",
        url: pageUrl,
        price: (props.priceCents / 100).toFixed(2),
        priceCurrency: props.currencyCode || "USD",
        availability: props.available
          ? "https://schema.org/InStock"
          : "https://schema.org/OutOfStock",
        seller: {
          "@type": "Person",
          name: props.sellerName,
          url: authorUrl(props.sellerUsername),
        },
      },
    });
  }

  if (props.kind === "post") {
    const interactions = [];
    if (props.likeCount !== undefined) interactions.push(counter(props.likeCount, "LikeAction"));
    if (props.commentCount !== undefined) interactions.push(counter(props.commentCount, "CommentAction"));
    if (props.shareCount !== undefined) interactions.push(counter(props.shareCount, "ShareAction"));

    graph.push({
      "@type": "SocialMediaPosting",
      "@id": `${pageUrl}#post`,
      mainEntityOfPage: { "@type": "WebPage", "@id": pageUrl },
      headline: props.body.replace(/\s+/g, " ").trim().slice(0, 110) || props.authorName,
      articleBody: props.body,
      datePublished: props.publishedAt,
      ...(props.image ? { image: [absoluteUrl(props.image)] } : {}),
      author: {
        "@type": "Person",
        name: props.authorName,
        url: authorUrl(props.authorUsername),
      },
      publisher,
      inLanguage: lang,
      ...(interactions.length > 0 ? { interactionStatistic: interactions } : {}),
    });
  }

  if (props.breadcrumb && props.breadcrumb.length > 0) {
    graph.push({
      "@type": "BreadcrumbList",
      itemListElement: props.breadcrumb.map((crumb, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: crumb.name,
        item: absoluteUrl(`/${props.locale}${crumb.path}`),
      })),
    });
  }

  if (graph.length === 0) return null;

  const json = JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(
    /</g,
    "\\u003c",
  );

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: json }}
    />
  );
}