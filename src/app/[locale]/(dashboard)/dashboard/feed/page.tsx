"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { api } from "@/lib/api-client";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { PostCard, PostComposer, type PostCardData } from "@/components/social";
// import { Button, Pagination } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { Rss, UserPlus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";

export default function FeedPage() {
  const t = useTranslations("social");
  const [page, setPage] = useState(1);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["feed", page],
    queryFn: () => api.getPage<PostCardData>("/feed", { query: { page, pageSize: 20 } }),
  });

  const posts = data?.items ?? [];

  return (
    <div className="space-y-6">
      <PageHeader title={t("feed")} description={t("feedDesc")} />

      <PostComposer />

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : posts.length === 0 ? (
        <EmptyState
          icon={Rss}
          title={t("emptyFeed")}
          description={t("emptyFeedDesc")}
          action={
            <Link href="/explore">
              <Button>
                <UserPlus className="me-1.5 h-4 w-4" aria-hidden="true" />
                Explore authors
              </Button>
            </Link>
          }
        />
      ) : (
        <>
          <div className="space-y-4">
            {posts.map((post) => (
              <PostCard key={post.id} post={post} />
            ))}
          </div>
          {data?.meta && data.meta.totalPages > 1 && (
            <Pagination
              page={data.meta.page}
              totalPages={data.meta.totalPages}
              onPageChange={setPage}
            />
          )}
        </>
      )}
    </div>
  );
}
