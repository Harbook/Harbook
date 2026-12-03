"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { BookOpen, FileText, MoreHorizontal, PencilLine, Plus, Trash2 } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
// import {
//   Badge,
//   Button,
//   DropdownMenu,
//   DropdownMenuContent,
//   DropdownMenuItem,
//   DropdownMenuTrigger,
//   Input,
//   Pagination,
//   Table,
//   TableBody,
//   TableCell,
//   TableHead,
//   TableHeader,
//   TableRow,
// } from "@/components/ui";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { LoadingState } from "@/components/shared/loading-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useDrafts } from "@/hooks/use-editor";
import { useDebounce } from "@/hooks/use-debounce";
import { useToast } from "@/hooks/use-toast";
import { formatRelativeTime } from "@/lib/format";
import { ApiClientError } from "@/lib/api-client";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";

export default function EditorDraftsPage() {
  const t = useTranslations("editor");
  const tCommon = useTranslations("common");
  const tNav = useTranslations("nav");
  const tRoot = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const toast = useToast();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [pendingDelete, setPendingDelete] = useState<{ id: string; title: string } | null>(null);
  const debouncedSearch = useDebounce(search, 300);

  const { drafts, meta, isLoading, isError, refetch, createDraft, isCreating, deleteDraft } =
    useDrafts({
      page,
      pageSize: 10,
      q: debouncedSearch.trim() || undefined,
      sort: "updated",
    });

  const create = async (type: "ARTICLE" | "BOOK") => {
    try {
      const draft = await createDraft({ type, title: t("untitled") });
      router.push(`/editor/${draft.id}`);
    } catch (error) {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    await deleteDraft(pendingDelete.id);
    toast.success(t("draftDeleted"));
    setPendingDelete(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("drafts")}
        description={t("emptyDraftsDesc")}
        actions={
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button loading={isCreating}>
                <Plus className="me-2 h-4 w-4" aria-hidden="true" />
                {t("newDraft")}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => void create("ARTICLE")}>
                <FileText className="h-4 w-4" aria-hidden="true" />
                {tNav("articles")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => void create("BOOK")}>
                <BookOpen className="h-4 w-4" aria-hidden="true" />
                {tNav("books")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        }
      />

      <Input
        aria-label={tCommon("search")}
        placeholder={tCommon("searchPlaceholder")}
        value={search}
        onChange={(event) => {
          setSearch(event.target.value);
          setPage(1);
        }}
      />

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : drafts.length === 0 ? (
        <EmptyState
          icon={PencilLine}
          title={t("emptyDrafts")}
          description={t("emptyDraftsDesc")}
          action={
            <Button onClick={() => void create("ARTICLE")} loading={isCreating}>
              <Plus className="me-2 h-4 w-4" aria-hidden="true" />
              {t("newDraft")}
            </Button>
          }
        />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("draftTitle")}</TableHead>
                <TableHead>{tCommon("status")}</TableHead>
                <TableHead>{tCommon("words")}</TableHead>
                <TableHead className="text-end">{tCommon("actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {drafts.map((draft) => (
                <TableRow key={draft.id}>
                  <TableCell>
                    <button
                      type="button"
                      className="text-start font-medium hover:text-primary"
                      onClick={() => router.push(`/editor/${draft.id}`)}
                    >
                      {draft.title}
                    </button>
                    <p className="text-xs text-muted-foreground">
                      {draft.type === "BOOK" ? tNav("books") : tNav("articles")} ·{" "}
                      {formatRelativeTime(draft.updatedAt, locale)}
                    </p>
                  </TableCell>
                  <TableCell>
                    <Badge variant={draft.publishedAt ? "success" : "secondary"}>
                      {draft.publishedAt ? tCommon("published") : tCommon("draft")}
                    </Badge>
                  </TableCell>
                  <TableCell className="tabular-nums">{draft.wordCount}</TableCell>
                  <TableCell className="text-end">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={tCommon("actions")}>
                          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => router.push(`/editor/${draft.id}`)}>
                          <PencilLine className="h-4 w-4" aria-hidden="true" />
                          {tCommon("edit")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="text-destructive"
                          onClick={() => setPendingDelete({ id: draft.id, title: draft.title })}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                          {tCommon("delete")}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {meta && (
            <Pagination page={meta.page} totalPages={meta.totalPages} onPageChange={setPage} />
          )}
        </>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title={t("deleteDraft")}
        description={pendingDelete?.title}
        confirmLabel={tCommon("delete")}
        destructive
        onConfirm={confirmDelete}
      />
    </div>
  );
}
