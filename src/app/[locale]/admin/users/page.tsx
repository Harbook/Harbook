"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { MoreHorizontal, Search, Shield, UserX } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import {
  Avatar,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
  Pagination,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
} from "@/components/ui";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { useDebounce } from "@/hooks/use-debounce";
import { useToast } from "@/hooks/use-toast";
import { formatDate } from "@/lib/format";
import { ROLE_KEYS } from "@/config/permissions";

interface AdminUser {
  id: string;
  email: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
  status: string;
  roleKey: string;
  roleName: string;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  stats: { articles: number; books: number; followers: number; orders: number };
}

const STATUSES = [undefined, "ACTIVE", "PENDING", "SUSPENDED", "BANNED"] as const;

export default function AdminUsersPage() {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [role, setRole] = useState<string | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [actionTarget, setActionTarget] = useState<{
    user: AdminUser;
    action: "suspend" | "ban" | "role";
  } | null>(null);
  const [reason, setReason] = useState("");
  const [newRole, setNewRole] = useState<string>("");
  const debounced = useDebounce(search, 300);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin", "users", page, status, role, debounced],
    queryFn: () =>
      api.getPage<AdminUser>("/admin/users", {
        query: { page, pageSize: 25, q: debounced || undefined, status, role },
      }),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
  const onError = (error: unknown) =>
    toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined);

  const updateMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      api.patch(`/admin/users/${id}`, body),
    onSuccess: () => {
      toast.success(tCommon("saved"));
      setActionTarget(null);
      setReason("");
      setNewRole("");
      invalidate();
    },
    onError,
  });

  const statusVariant: Record<string, "success" | "warning" | "destructive" | "secondary"> = {
    ACTIVE: "success",
    PENDING: "warning",
    SUSPENDED: "warning",
    BANNED: "destructive",
  };

  return (
    <div className="space-y-6">
      <PageHeader title={t("users")} description={t("usersDesc")} />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder={tCommon("searchPlaceholder")}
            className="ps-9"
          />
        </div>
        {STATUSES.map((s) => (
          <Button
            key={s ?? "all"}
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
        <Select
          value={role ?? ""}
          onValueChange={(value) => {
            setRole(value || undefined);
            setPage(1);
          }}
        >
          <SelectTrigger className="w-auto min-w-[140px]">
            <SelectValue placeholder={tCommon("role" as never) ?? "Role"} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">{t("all")}</SelectItem>
            {ROLE_KEYS.map((key) => (
              <SelectItem key={key} value={key}>
                {key}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (data?.items.length ?? 0) === 0 ? (
        <EmptyState icon={Shield} title={t("noUsers" as never) ?? "No users"} />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{tCommon("user" as never) ?? "User"}</TableHead>
                <TableHead>{tCommon("email" as never) ?? "Email"}</TableHead>
                <TableHead>{tCommon("role" as never) ?? "Role"}</TableHead>
                <TableHead>{tCommon("status")}</TableHead>
                <TableHead>{t("joined")}</TableHead>
                <TableHead className="text-end">{tCommon("actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data!.items.map((user) => (
                <TableRow key={user.id}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Avatar src={user.avatarUrl} name={user.name ?? user.username} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate font-medium">{user.name ?? user.username}</p>
                        <p className="truncate text-xs text-muted-foreground">@{user.username}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {user.email}
                    {!user.emailVerified && (
                      <Badge variant="warning" className="ms-2 text-[10px]">
                        unverified
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">{user.roleKey}</Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={statusVariant[user.status] ?? "secondary"}>{user.status}</Badge>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {formatDate(user.createdAt, locale)}
                  </TableCell>
                  <TableCell className="text-end">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          aria-label={tCommon("actions")}
                        >
                          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onClick={() => {
                            setActionTarget({ user, action: "role" });
                            setNewRole(user.roleKey);
                          }}
                        >
                          <Shield className="me-2 h-4 w-4" aria-hidden="true" />
                          Change role
                        </DropdownMenuItem>
                        {user.status !== "SUSPENDED" && (
                          <DropdownMenuItem
                            onClick={() => setActionTarget({ user, action: "suspend" })}
                          >
                            <UserX className="me-2 h-4 w-4" aria-hidden="true" />
                            {t("suspend")}
                          </DropdownMenuItem>
                        )}
                        {user.status === "SUSPENDED" && (
                          <DropdownMenuItem
                            onClick={() =>
                              updateMutation.mutate({ id: user.id, body: { status: "ACTIVE" } })
                            }
                          >
                            {t("reinstate")}
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {data!.meta.totalPages > 1 && (
            <Pagination
              page={data!.meta.page}
              totalPages={data!.meta.totalPages}
              onPageChange={setPage}
            />
          )}
        </>
      )}

      {actionTarget?.action === "suspend" && (
        <Dialog open onOpenChange={(open) => !open && setActionTarget(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{t("suspend")}</DialogTitle>
            </DialogHeader>
            <Textarea
              label={t("suspendReason")}
              rows={3}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
            <DialogFooter>
              <Button variant="outline" onClick={() => setActionTarget(null)}>
                {tCommon("cancel")}
              </Button>
              <Button
                variant="destructive"
                onClick={() =>
                  updateMutation.mutate({
                    id: actionTarget.user.id,
                    body: { status: "SUSPENDED", reason: reason.trim(), revokeSessions: true },
                  })
                }
                loading={updateMutation.isPending}
                disabled={!reason.trim()}
              >
                {t("suspend")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {actionTarget?.action === "role" && (
        <Dialog open onOpenChange={(open) => !open && setActionTarget(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Change role</DialogTitle>
            </DialogHeader>
            <Select value={newRole} onValueChange={setNewRole}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLE_KEYS.map((key) => (
                  <SelectItem key={key} value={key}>
                    {key}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <DialogFooter>
              <Button variant="outline" onClick={() => setActionTarget(null)}>
                {tCommon("cancel")}
              </Button>
              <Button
                onClick={() =>
                  updateMutation.mutate({ id: actionTarget.user.id, body: { roleKey: newRole } })
                }
                loading={updateMutation.isPending}
                disabled={newRole === actionTarget.user.roleKey}
              >
                {tCommon("save")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
