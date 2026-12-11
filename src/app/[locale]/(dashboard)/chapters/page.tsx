"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, GripVertical, Layers, Plus, Trash2 } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { LoadingState } from "@/components/shared/loading-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useToast } from "@/hooks/use-toast";
import { formatRelativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

interface BookRow {
  id: string;
  slug: string;
  title: string;
  status: string;
  chapterCount: number;
  wordCount: number;
}

interface ChapterRow {
  id: string;
  bookId: string;
  title: string;
  slug: string;
  orderIndex: number;
  status: string;
  isFreePreview: boolean;
  wordCount: number;
  publishedAt: string | null;
  updatedAt: string;
}

export default function ChaptersPage() {
  const t = useTranslations("chapters");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [bookId, setBookId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [freePreview, setFreePreview] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ChapterRow | null>(null);

  const books = useQuery({
    queryKey: ["chapters", "books"],
    queryFn: () => api.getPage<BookRow>("/books", { query: { mine: true, pageSize: 50 } }),
  });

  const bookItems = books.data?.items ?? [];
  const activeBookId = bookId ?? bookItems[0]?.id ?? null;

  /**
   * Reordering submits the full chapter id list, so the complete set must be
   * loaded. The API caps pageSize at MAX_PAGE_SIZE, therefore walk every page
   * instead of asking for an oversized page (which returns 422).
   */
  const chapters = useQuery({
    queryKey: ["chapters", activeBookId],
    queryFn: () => api.getAll<ChapterRow>("/chapters", { query: { bookId: activeBookId! } }),
    enabled: Boolean(activeBookId),
  });

  const ordered = useMemo(
    () => [...(chapters.data ?? [])].sort((a, b) => a.orderIndex - b.orderIndex),
    [chapters.data],
  );

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["chapters"] });
    void queryClient.invalidateQueries({ queryKey: ["publish"] });
  };

  const onError = (error: unknown) =>
    toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined);

  const create = useMutation({
    mutationFn: () =>
      api.post("/chapters", {
        bookId: activeBookId!,
        title: newTitle.trim(),
        isFreePreview: freePreview,
      }),
    onSuccess: () => {
      toast.success(t("created"));
      setCreateOpen(false);
      setNewTitle("");
      setFreePreview(false);
      invalidate();
    },
    onError,
  });

  const reorder = useMutation({
    mutationFn: (ids: string[]) => api.put("/chapters", { bookId: activeBookId!, chapterIds: ids }),
    onSuccess: invalidate,
    onError,
  });

  const togglePreview = useMutation({
    mutationFn: ({ id, value }: { id: string; value: boolean }) =>
      api.patch(`/chapters/${id}`, { isFreePreview: value }),
    onSuccess: invalidate,
    onError,
  });

  const publish = useMutation({
    mutationFn: (id: string) =>
      api.post("/publishing/publish", { targetType: "CHAPTER", targetId: id }),
    onSuccess: () => {
      toast.success(t("published"));
      invalidate();
    },
    onError,
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.del(`/chapters/${id}`),
    onSuccess: () => {
      toast.success(t("deleted"));
      setDeleteTarget(null);
      invalidate();
    },
    onError,
  });

  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= ordered.length) return;
    const ids = ordered.map((chapter) => chapter.id);
    const [moved] = ids.splice(index, 1);
    if (!moved) return;
    ids.splice(target, 0, moved);
    reorder.mutate(ids);
  };

  if (books.isLoading) return <LoadingState />;
  if (books.isError) return <ErrorState onRetry={() => void books.refetch()} />;

  if (bookItems.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader title={t("title")} description={t("subtitle")} />
        <EmptyState
          icon={Layers}
          title={t("noBooks")}
          description={t("noBooksDesc")}
          action={
            <Link href="/editor">
              <Button>{t("createBook")}</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const activeBook = bookItems.find((book) => book.id === activeBookId);

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          <Button onClick={() => setCreateOpen(true)} disabled={!activeBookId}>
            <Plus className="me-2 h-4 w-4" aria-hidden="true" />
            {t("addChapter")}
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
        <Select value={activeBookId ?? ""} onValueChange={setBookId}>
          <SelectTrigger label={t("book")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {bookItems.map((book) => (
              <SelectItem key={book.id} value={book.id}>
                {book.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {activeBook && (
          <Card>
            <CardContent className="flex flex-wrap items-center gap-3 p-4 text-xs">
              <Badge variant={activeBook.status === "PUBLISHED" ? "success" : "secondary"}>
                {activeBook.status}
              </Badge>
              <span className="tabular-nums text-muted-foreground">
                {ordered.length} {t("chaptersCount")}
              </span>
              <span className="tabular-nums text-muted-foreground">
                {(activeBook.wordCount ?? 0).toLocaleString(locale)} {t("wordsTotal")}
              </span>
              <Link
                href={`/books/${activeBook.slug}`}
                className="ms-auto font-medium text-primary hover:underline"
              >
                {tCommon("preview")}
              </Link>
            </CardContent>
          </Card>
        )}
      </div>

      {chapters.isLoading ? (
        <LoadingState />
      ) : chapters.isError ? (
        <ErrorState onRetry={() => void chapters.refetch()} />
      ) : ordered.length === 0 ? (
        <EmptyState
          icon={Layers}
          title={t("empty")}
          description={t("emptyDesc")}
          action={<Button onClick={() => setCreateOpen(true)}>{t("addChapter")}</Button>}
        />
      ) : (
        <ul className="space-y-2">
          {ordered.map((chapter, index) => (
            <li key={chapter.id}>
              <Card className={cn("transition-colors", reorder.isPending && "opacity-70")}>
                <CardContent className="flex flex-wrap items-center gap-3 p-4">
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <GripVertical className="h-4 w-4" aria-hidden="true" />
                    <span className="w-6 text-center text-sm font-bold tabular-nums">
                      {index + 1}
                    </span>
                  </span>

                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/dashboard/chapters/${chapter.id}`}
                      className="block truncate font-medium hover:text-primary"
                    >
                      {chapter.title}
                    </Link>
                    <p className="text-[11px] tabular-nums text-muted-foreground">
                      {(chapter.wordCount ?? 0).toLocaleString(locale)} ·{" "}
                      {formatRelativeTime(chapter.updatedAt, locale)}
                    </p>
                  </div>

                  <Badge variant={chapter.status === "PUBLISHED" ? "success" : "secondary"}>
                    {chapter.status}
                  </Badge>

                  <Switch
                    label={t("freePreview")}
                    checked={chapter.isFreePreview}
                    onCheckedChange={(value) => togglePreview.mutate({ id: chapter.id, value })}
                    className="hidden lg:flex"
                  />

                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => move(index, -1)}
                      disabled={index === 0 || reorder.isPending}
                      aria-label={t("moveUp")}
                    >
                      <ArrowUp className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => move(index, 1)}
                      disabled={index === ordered.length - 1 || reorder.isPending}
                      aria-label={t("moveDown")}
                    >
                      <ArrowDown className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    {chapter.status !== "PUBLISHED" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => publish.mutate(chapter.id)}
                        loading={publish.isPending && publish.variables === chapter.id}
                      >
                        {tCommon("publish")}
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive"
                      onClick={() => setDeleteTarget(chapter)}
                      aria-label={tCommon("delete")}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("addChapter")}</DialogTitle>
          </DialogHeader>
          <Input
            label={t("chapterTitle")}
            value={newTitle}
            onChange={(event) => setNewTitle(event.target.value)}
            autoFocus
          />
          <Switch
            label={t("freePreview")}
            description={t("freePreviewDesc")}
            checked={freePreview}
            onCheckedChange={setFreePreview}
          />
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setCreateOpen(false)}
              disabled={create.isPending}
            >
              {tCommon("cancel")}
            </Button>
            <Button
              onClick={() => create.mutate()}
              loading={create.isPending}
              disabled={newTitle.trim().length === 0}
            >
              {tCommon("create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={t("deleteChapter")}
        description={deleteTarget?.title}
        confirmLabel={tCommon("delete")}
        destructive
        onConfirm={async () => {
          if (deleteTarget) await remove.mutateAsync(deleteTarget.id);
        }}
      />
    </div>
  );
}
