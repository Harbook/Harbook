"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Plus, RefreshCw, Search, ShieldCheck, Star, Trash2 } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/shared/error-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import {
  GatewayWizard,
  type AdapterInfo,
  type GatewayRecord,
} from "@/components/admin/gateway-wizard";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/format";

interface GatewaysResponse {
  gateways: GatewayRecord[];
  adapters: AdapterInfo[];
}

export default function AdminGatewaysPage() {
  const t = useTranslations("gatewayConsole");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [wizardOpen, setWizardOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GatewayRecord | null>(null);
  const [search, setSearch] = useState("");
  const [adapterFilter, setAdapterFilter] = useState("all");
  const [modeFilter, setModeFilter] = useState("all");

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["admin", "gateways"],
    queryFn: () => api.get<GatewaysResponse>("/admin/payment-gateways"),
  });

  const detail = useQuery({
    queryKey: ["admin", "gateways", editingId],
    queryFn: () =>
      api
        .get<{ gateway: GatewayRecord }>(`/admin/payment-gateways/${editingId}`)
        .then((d) => d.gateway),
    enabled: Boolean(editingId),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["admin", "gateways"] });
  const onError = (error: unknown) =>
    toast.error(t("errSave"), error instanceof ApiClientError ? error.message : undefined);

  const toggle = useMutation({
    mutationFn: ({ id, isEnabled }: { id: string; isEnabled: boolean }) =>
      api.patch(`/admin/payment-gateways/${id}`, { isEnabled }),
    onSuccess: invalidate,
    onError,
  });

  const makeDefault = useMutation({
    mutationFn: (gatewayKey: string) =>
      api.patch("/admin/settings", { defaultGatewayKey: gatewayKey, checkoutEnabled: true }),
    onSuccess: () => {
      toast.success(t("saved"));
      void invalidate();
      void queryClient.invalidateQueries({ queryKey: ["admin", "settings"] });
    },
    onError,
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.del(`/admin/payment-gateways/${id}`),
    onSuccess: () => {
      toast.success(t("deleted"));
      setDeleteTarget(null);
      void invalidate();
    },
    onError,
  });

  const test = useMutation({
    mutationFn: (id: string) =>
      api.post<{ result: { ok: boolean; message: string } }>(
        `/admin/payment-gateways/${id}/test`,
        {},
      ),
    onSuccess: ({ result }) => {
      if (result.ok) toast.success(t("testOk"), result.message);
      else toast.error(t("testFailed"), result.message);
      void invalidate();
    },
    onError,
  });

  const gateways = useMemo(() => data?.gateways ?? [], [data?.gateways]);
  const adapters = data?.adapters ?? [];

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return gateways.filter((gateway) => {
      if (adapterFilter !== "all" && gateway.adapter !== adapterFilter) return false;
      if (modeFilter !== "all" && gateway.mode !== modeFilter) return false;
      if (!query) return true;
      return (
        gateway.name.toLowerCase().includes(query) ||
        gateway.key.toLowerCase().includes(query) ||
        gateway.adapter.toLowerCase().includes(query)
      );
    });
  }, [gateways, search, adapterFilter, modeFilter]);

  const stats = useMemo(
    () => ({
      total: gateways.length,
      enabled: gateways.filter((gateway) => gateway.isEnabled).length,
      default: gateways.filter((gateway) => gateway.isDefault).length,
      missing: gateways.filter((gateway) => !gateway.hasCredentials).length,
    }),
    [gateways],
  );

  if (isError) return <ErrorState onRetry={() => void refetch()} />;

  const openCreate = () => {
    setEditingId(null);
    setWizardOpen(true);
  };

  const openEdit = (id: string) => {
    setEditingId(id);
    setWizardOpen(true);
  };

  const closeWizard = () => {
    setWizardOpen(false);
    setEditingId(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => void refetch()} loading={isFetching}>
              <RefreshCw className="me-2 h-4 w-4" aria-hidden="true" />
              {t("refresh")}
            </Button>
            <Button onClick={openCreate}>
              <Plus className="me-2 h-4 w-4" aria-hidden="true" />
              {t("add")}
            </Button>
          </div>
        }
      />

      {/* Stats */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: t("statTotal"), value: stats.total },
          { label: t("statEnabled"), value: stats.enabled },
          { label: t("statDefault"), value: stats.default },
          { label: t("statMissing"), value: stats.missing },
        ].map((stat) => (
          <Card key={stat.label}>
            <CardContent className="p-4">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">{stat.label}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {isLoading ? <Skeleton className="h-7 w-12" /> : stat.value}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchPlaceholder")}
            className="ps-9"
          />
        </div>
        <Select value={adapterFilter} onValueChange={setAdapterFilter}>
          <SelectTrigger className="w-auto min-w-[160px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("allAdapters")}</SelectItem>
            {adapters.map((adapter) => (
              <SelectItem key={adapter.key} value={adapter.key}>
                {adapter.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={modeFilter} onValueChange={setModeFilter}>
          <SelectTrigger className="w-auto min-w-[140px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("allModes")}</SelectItem>
            <SelectItem value="SANDBOX">{t("sandbox")}</SelectItem>
            <SelectItem value="LIVE">{t("live")}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Cards */}
      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <Card key={index}>
              <CardContent className="p-6">
                <Skeleton className="h-32 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="space-y-3 p-10 text-center">
            <p className="text-sm font-medium">{t("empty")}</p>
            <p className="text-xs text-muted-foreground">{t("emptyDesc")}</p>
            <Button onClick={openCreate}>
              <Plus className="me-2 h-4 w-4" aria-hidden="true" />
              {t("add")}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((gateway) => (
            <Card
              key={gateway.id}
              className={gateway.isDefault ? "border-[hsl(var(--ink)/0.5)]" : ""}
            >
              <CardContent className="space-y-3 p-6">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {gateway.logoUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={gateway.logoUrl}
                          alt=""
                          className="h-6 w-6 rounded object-contain"
                        />
                      )}
                      <h3 className="font-semibold">{gateway.name}</h3>
                      {gateway.isDefault && (
                        <Badge className="gap-1">
                          <Star className="h-3 w-3" aria-hidden="true" />
                          {t("default")}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {gateway.key} · {gateway.adapter} ·{" "}
                      {gateway.mode === "LIVE" ? t("live") : t("sandbox")}
                    </p>
                  </div>
                  <Switch
                    checked={gateway.isEnabled}
                    onCheckedChange={(next) => toggle.mutate({ id: gateway.id, isEnabled: next })}
                  />
                </div>

                {gateway.description && (
                  <p className="text-sm text-muted-foreground">{gateway.description}</p>
                )}

                <div className="flex flex-wrap gap-1">
                  {gateway.supportsPayments && <Badge variant="outline">{t("payments")}</Badge>}
                  {gateway.supportsPayouts && <Badge variant="outline">{t("payouts")}</Badge>}
                  {gateway.supportsSubscriptions && (
                    <Badge variant="outline">{t("subscriptions")}</Badge>
                  )}
                  <Badge variant={gateway.hasCredentials ? "success" : "warning"}>
                    {gateway.hasCredentials ? t("credentialsSet") : t("noCredentials")}
                  </Badge>
                  {gateway.lastTestStatus && (
                    <Badge variant={gateway.lastTestStatus === "ok" ? "success" : "destructive"}>
                      {gateway.lastTestStatus === "ok" ? t("testOk") : t("testFailed")}
                    </Badge>
                  )}
                </div>

                <p className="text-xs tabular-nums text-muted-foreground">
                  {t("feeType")}: {gateway.feeType}
                  {gateway.feePercentBps > 0 && ` · ${(gateway.feePercentBps / 100).toFixed(2)}%`}
                  {gateway.feeFixedCents > 0 &&
                    ` · ${formatCurrency(gateway.feeFixedCents, gateway.feeCurrencyCode || "USD", locale)}`}
                </p>

                <div className="flex flex-wrap gap-2 pt-2">
                  <Button size="sm" variant="outline" onClick={() => openEdit(gateway.id)}>
                    {tCommon("edit")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => test.mutate(gateway.id)}
                    loading={test.isPending && test.variables === gateway.id}
                  >
                    <ShieldCheck className="me-1 h-3 w-3" aria-hidden="true" />
                    {t("test")}
                  </Button>
                  {!gateway.isDefault && gateway.hasCredentials && gateway.isEnabled && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => makeDefault.mutate(gateway.key)}
                      loading={makeDefault.isPending}
                    >
                      {t("makeDefault")}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => setDeleteTarget(gateway)}
                    disabled={gateway.isDefault}
                  >
                    <Trash2 className="me-1 h-3 w-3" aria-hidden="true" />
                    {tCommon("delete")}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Wizard */}
      <Dialog open={wizardOpen} onOpenChange={(open) => !open && closeWizard()}>
        <DialogContent className="max-h-[92dvh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingId ? t("edit") : t("add")}</DialogTitle>
          </DialogHeader>
          {editingId && detail.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <GatewayWizard
              adapters={adapters}
              gateway={editingId ? (detail.data ?? null) : null}
              onSaved={() => {
                closeWizard();
                void invalidate();
              }}
              onCancel={closeWizard}
            />
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={t("deleteTitle")}
        description={deleteTarget?.name}
        confirmLabel={tCommon("delete")}
        destructive
        onConfirm={async () => {
          if (deleteTarget) await remove.mutateAsync(deleteTarget.id);
        }}
      />
    </div>
  );
}
