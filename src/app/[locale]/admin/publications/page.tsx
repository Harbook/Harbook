"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { BookOpen, FileText, MoreHorizontal, Trash2, Undo2 } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
// import {
//   Avatar,
//   Badge,
//   Button,
//   Dialog,
//   DialogContent,
//   DialogFooter,
//   DialogHeader,
//   DialogTitle,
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
//   Textarea,
// } from "@/components/ui";
import { PageHeader } from "@/components/shared/page-header";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { useToast } from "@/hooks/use-toast";
import { useDebounce } from "@/hooks/use-debounce";
import { formatCompact, formatDate } from "@/lib/format";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Pagination } from "@/components/ui/pagination";

interface Publication {
  id: string;
  type: "ARTICLE" | "BOOK";
  title: string;
  slug: string;
  status: string;
  access: string;
  priceCents: number;
  currencyCode: string;
  viewCount: number;
  wordCount: number;
  publishedAt: string | null;
  createdAt: string;
  author: { id: string; username: string; name: string | null; avatarUrl: string | null };
}

export default function AdminPublicationsPage() {
  const t = useTranslations("admin");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [type, setType] = useState<"ARTICLE" | "BOOK" | undefined>(undefined);
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [unpublishTarget, setUnpublishTarget] = useState<Publication | null>(null);
  const [reason, setReason] = useState("");
  const debouncedSearch = useDebounce(search, 300);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin", "publications", page, type, status, debouncedSearch],
    queryFn: () =>
      api.getPage<Publication>("/admin/publications", {
        query: { page, pageSize: 20, type, status, q: debouncedSearch || undefined },
      }),
  });

  const unpublishMutation = useMutation({
    mutationFn: () =>
      api.del(`/admin/publications/${unpublishTarget!.id}`, {
        body: { type: unpublishTarget!.type, reason: reason.trim() },
      } as never),
    onSuccess: () => {
      toast.success(tRoot("common.saved"));
      setUnpublishTarget(null);
      setReason("");
      void queryClient.invalidateQueries({ queryKey: ["admin", "publications"] });
    },
    onError: (error) => {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  const republishMutation = useMutation({
    mutationFn: (pub: Publication) =>
      api.put(`/admin/publications/${pub.id}`, { type: pub.type } as never),
    onSuccess: () => {
      toast.success(tRoot("common.saved"));
      void queryClient.invalidateQueries({ queryKey: ["admin", "publications"] });
    },
    onError: (error) => {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader title={t("publications")} description={t("publicationsDesc")} />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={tRoot("common.searchPlaceholder")}
          />
        </div>
        {/* `as const` narrows each element to `"ARTICLE" | "BOOK" | undefined` */}
        {([undefined, "ARTICLE", "BOOK"] as const).map((t2) => (
          <Button
            key={t2 ?? "all"}
            variant={type === t2 ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setType(t2);
              setPage(1);
            }}
          >
            {t2 ?? t("all")}
          </Button>
        ))}
        {[undefined, "PUBLISHED", "DRAFT", "UNPUBLISHED"].map((s) => (
          <Button
            key={s ?? "all-status"}
            variant={status === s ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setStatus(s);
              setPage(1);
            }}
          >
            {s ?? t("all")}
          </Button>
        ))}
      </div>

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{tRoot("common.title")}</TableHead>
                <TableHead>{t("author")}</TableHead>
                <TableHead>{tRoot("common.status")}</TableHead>
                <TableHead className="text-end">{t("viewCount")}</TableHead>
                <TableHead className="text-end">{tRoot("common.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data?.items ?? []).map((pub) => (
                <TableRow key={pub.id}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      {pub.type === "ARTICLE" ? (
                        <FileText className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                      ) : (
                        <BookOpen className="teal-text h-4 w-4" aria-hidden="true" />
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-medium">{pub.title}</p>
                        <p className="truncate text-xs text-muted-foreground">{pub.slug}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Avatar
                        src={pub.author.avatarUrl}
                        name={pub.author.name ?? pub.author.username}
                        size="sm"
                      />
                      <div>
                        <p className="text-sm font-medium">
                          {pub.author.name ?? pub.author.username}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatDate(pub.createdAt, locale)}
                        </p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        pub.status === "PUBLISHED"
                          ? "success"
                          : pub.status === "UNPUBLISHED"
                            ? "warning"
                            : "secondary"
                      }
                    >
                      {pub.status}
                    </Badge>
                    <Badge variant="outline" className="ms-1 text-[10px]">
                      {pub.access}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {formatCompact(pub.viewCount, locale)}
                  </TableCell>
                  <TableCell className="text-end">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          aria-label={tRoot("common.actions")}
                        >
                          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {pub.status === "PUBLISHED" ? (
                          <DropdownMenuItem
                            className="text-destructive"
                            onClick={() => setUnpublishTarget(pub)}
                          >
                            <Trash2 className="me-2 h-4 w-4" aria-hidden="true" />
                            {t("unpublish")}
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem
                            onClick={() => republishMutation.mutate(pub)}
                            disabled={republishMutation.isPending}
                          >
                            <Undo2 className="me-2 h-4 w-4" aria-hidden="true" />
                            {tRoot("common.publish")}
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {data?.meta && data.meta.totalPages > 1 && (
            <Pagination
              page={data.meta.page}
              totalPages={data.meta.totalPages}
              onPageChange={setPage}
            />
          )}
        </>
      )}

      <Dialog
        open={unpublishTarget !== null}
        onOpenChange={(open) => !open && setUnpublishTarget(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("unpublish")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{unpublishTarget?.title}</p>
          <Textarea
            label={t("removeReason")}
            hint={t("removeReasonHint")}
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setUnpublishTarget(null)}
              disabled={unpublishMutation.isPending}
            >
              {tRoot("common.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={() => unpublishMutation.mutate()}
              loading={unpublishMutation.isPending}
              disabled={!reason.trim()}
            >
              {t("unpublish")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
