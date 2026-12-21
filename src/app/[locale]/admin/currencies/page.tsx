"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Plus, Trash2, Star } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import {
  Badge,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Switch,
} from "@/components/ui";
import { PageHeader } from "@/components/shared/page-header";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useToast } from "@/hooks/use-toast";

/** Provider that can charge in a currency, resolved from the gateway rows. */
interface SupportingProvider {
  key: string;
  name: string;
  logoUrl: string | null;
  mode: string;
  isReady: boolean;
}

interface CurrencyRow {
  code: string;
  name: string;
  symbol: string;
  decimals: number;
  isActive: boolean;
  isDefault: boolean;
  /** Legacy column — displayed only as a hint, never as the source of truth. */
  stripeSupported: boolean;
  sortOrder: number;
  /** CHANGE (dynamic-gateways): computed from PaymentGateway.supportedCurrencies. */
  supportedBy: SupportingProvider[];
  readyCount: number;
  isChargeable: boolean;
}

export default function AdminCurrenciesPage() {
  const t = useTranslations("admin");
  const tGateway = useTranslations("gatewayConsole");
  const tRoot = useTranslations();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CurrencyRow | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin", "currencies"],
    queryFn: () =>
      api.get<{ currencies: CurrencyRow[] }>("/admin/currencies").then((d) => d.currencies),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["admin", "currencies"] });
  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  const deleteMutation = useMutation({
    mutationFn: (code: string) => api.del("/admin/currencies", { body: { code } } as never),
    onSuccess: () => {
      setDeleteTarget(null);
      void invalidate();
    },
    onError,
  });

  const toggleActiveMutation = useMutation({
    mutationFn: ({ code, isActive }: { code: string; isActive: boolean }) =>
      api.patch("/admin/currencies", { code, isActive }),
    onSuccess: invalidate,
    onError,
  });

  const makeDefaultMutation = useMutation({
    mutationFn: (code: string) => api.patch("/admin/currencies", { code, isDefault: true }),
    onSuccess: invalidate,
    onError,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("currencies")}
        description={t("currenciesDesc")}
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="me-2 h-4 w-4" aria-hidden="true" />
            {t("addCurrency")}
          </Button>
        }
      />

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(data ?? []).map((c) => (
            <Card key={c.code} className={c.isDefault ? "border-[hsl(var(--amber)/0.5)]" : ""}>
              <CardContent className="space-y-3 p-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-2xl font-bold">{c.symbol}</span>
                      <Badge variant="secondary">{c.code}</Badge>
                      {c.isDefault && (
                        <Badge className="gap-1">
                          <Star className="h-3 w-3" aria-hidden="true" />
                          {t("default")}
                        </Badge>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground">{c.name}</p>
                  </div>
                  <Switch
                    checked={c.isActive}
                    onCheckedChange={(next) =>
                      toggleActiveMutation.mutate({ code: c.code, isActive: next })
                    }
                  />
                </div>

                <div className="grid grid-cols-2 gap-2 border-t pt-3 text-xs">
                  <div>
                    <p className="text-muted-foreground">{t("decimals")}</p>
                    <p className="font-semibold tabular-nums">{c.decimals}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">{t("sortOrder")}</p>
                    <p className="font-semibold tabular-nums">{c.sortOrder}</p>
                  </div>
                </div>

                {/* CHANGE (dynamic-gateways): real provider support instead of a
                    hardcoded "Supported in Stripe" tick. */}
                <div className="space-y-1.5 border-t pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-muted-foreground">{tGateway("supportedBy")}</p>
                    <Badge variant={c.isChargeable ? "success" : "warning"}>{c.readyCount}</Badge>
                  </div>
                  {c.supportedBy.length === 0 ? (
                    <p className="text-[11px] text-[hsl(var(--amber))]">{tGateway("noGateways")}</p>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {c.supportedBy.map((provider) => (
                        <Badge
                          key={provider.key}
                          variant={provider.isReady ? "outline" : "secondary"}
                          className="text-[10px]"
                        >
                          {provider.name}
                          {!provider.isReady && ` · ${tGateway("notReady")}`}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex gap-2">
                  {!c.isDefault && c.isActive && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => makeDefaultMutation.mutate(c.code)}
                    >
                      {t("makeDefault")}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => setDeleteTarget(c)}
                    disabled={c.isDefault}
                  >
                    <Trash2 className="me-1 h-3 w-3" aria-hidden="true" />
                    {tRoot("common.delete")}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {createOpen && <CurrencyFormDialog onClose={() => setCreateOpen(false)} />}

      {/* CHANGE: replaces the native confirm() with the shared dialog. */}
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={tRoot("common.delete")}
        description={deleteTarget ? `${deleteTarget.code} — ${deleteTarget.name}` : undefined}
        confirmLabel={tRoot("common.delete")}
        destructive
        onConfirm={async () => {
          if (deleteTarget) await deleteMutation.mutateAsync(deleteTarget.code);
        }}
      />
    </div>
  );
}

function CurrencyFormDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations("admin");
  const tRoot = useTranslations();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [form, setForm] = useState({
    code: "",
    name: "",
    symbol: "",
    decimals: 2,
    isActive: true,
    isDefault: false,
    // Kept for backward compatibility with the existing column.
    stripeSupported: true,
    sortOrder: 0,
  });

  const mutation = useMutation({
    mutationFn: () => api.post("/admin/currencies", form),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "currencies"] });
      toast.success(tRoot("common.saved"));
      onClose();
    },
    onError: (error) => {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("addCurrency")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label={t("currencyCode")}
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              maxLength={3}
              placeholder="USD"
            />
            <Input
              label={t("symbol")}
              value={form.symbol}
              onChange={(e) => setForm({ ...form, symbol: e.target.value })}
              maxLength={8}
              placeholder="$"
            />
          </div>
          <Input
            label={t("currencyName")}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="US Dollar"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label={t("decimals")}
              type="number"
              min={0}
              max={4}
              value={form.decimals}
              onChange={(e) => setForm({ ...form, decimals: Number(e.target.value) })}
            />
            <Input
              label={t("sortOrder")}
              type="number"
              min={0}
              value={form.sortOrder}
              onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })}
            />
          </div>
          <div className="flex flex-wrap gap-4">
            <Switch
              label={t("isActive")}
              checked={form.isActive}
              onCheckedChange={(v) => setForm({ ...form, isActive: v })}
            />
            <Switch
              label={t("isDefault")}
              checked={form.isDefault}
              onCheckedChange={(v) => setForm({ ...form, isDefault: v })}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            {tRoot("common.cancel")}
          </Button>
          <Button onClick={() => mutation.mutate()} loading={mutation.isPending}>
            {tRoot("common.create")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
