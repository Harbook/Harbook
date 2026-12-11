import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChevronLeft } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { getPost } from "@/server/social/post.service";
import { isAppError } from "@/server/core/errors";
import { PostCard } from "@/components/social/post-card";
import { truncate } from "@/lib/utils";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}): Promise<Metadata> {
  const { id } = await params;

  const store = await cookies();
  const token = store.get(ACCESS_TOKEN_COOKIE)?.value;
  const session = token ? await verifyAccessToken(token) : null;

  try {
    const post = await getPost(id, session?.sub ?? null);
    const title = truncate(post.body, 70) || post.author.username;
    return {
      title,
      description: truncate(post.body, 160),
      alternates: { canonical: `/posts/${id}` },
      openGraph: { type: "article", title, description: truncate(post.body, 160) },
      twitter: { card: "summary", title, description: truncate(post.body, 160) },
      // Private and followers-only posts must never be indexed.
      robots: post.visibility === "PUBLIC" ? undefined : { index: false, follow: false },
    };
  } catch {
    return { title: "Post", robots: { index: false, follow: false } };
  }
}

export default async function PostPermalinkPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const store = await cookies();
  const token = store.get(ACCESS_TOKEN_COOKIE)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  const viewerId = session?.sub ?? null;

  let post;
  try {
    post = await getPost(id, viewerId);
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") notFound();
    throw error;
  }

  const t = await getTranslations();
  const authorName = post.author.name ?? post.author.username;

  return (
    <div className="mx-auto max-w-2xl space-y-5 px-4 py-10 sm:px-6 sm:py-14">
      <Link
        href={`/authors/${post.author.username}`}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {authorName}
      </Link>

      <h1 className="text-xl font-semibold tracking-tight">{t("social.post")}</h1>

      <PostCard post={post} defaultCommentsOpen />

      <div className="text-center">
        <Link
          href={`/authors/${post.author.username}?tab=posts`}
          className="text-sm font-medium text-primary hover:underline"
        >
          {t("social.moreFromAuthor")}
        </Link>
      </div>
    </div>
  );
}
