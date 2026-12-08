"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Coins, Pencil, Plus, Trash2 } from "lucide-react";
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
  Textarea,
} from "@/components/ui";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PageHeader } from "@/components/shared/page-header";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/format";
import { toMinorUnits } from "@/config/pricing";
import { PLAN_FEATURE_CATALOG } from "@/config/features";

interface PlanPrice {
  id: string;
  currencyCode: string;
  interval: "MONTH" | "YEAR";
  amountCents: number;
  isActive: boolean;
}

interface Plan {
  id: string;
  key: string;
  name: string;
  description: string | null;
  features: string[];
  aiMonthlyRequests: number;
  aiMonthlyTokens: number;
  maxBooks: number;
  maxDrafts: number;
  platformFeeBps: number;
  trialDays: number;
  isFeatured: boolean;
  isActive: boolean;
  sortOrder: number;
  prices: PlanPrice[];
}

interface CurrencyOption {
  code: string;
  name: string;
  decimals: number;
  isDefault: boolean;
}

type BillingInterval = "MONTH" | "YEAR";

/**
 * Feature keys use dots ("ai.suggest") while translation keys are camelCase
 * ("planFeatures.aiSuggest"). next-intl treats dots as nesting separators, so
 * the catalog must map key -> labelKey and be translated from the root.
 */
const FEATURE_LABELS = new Map<string, (typeof PLAN_FEATURE_CATALOG)[number]["labelKey"]>(
  PLAN_FEATURE_CATALOG.map((feature) => [feature.key, feature.labelKey]),
);

export default function AdminPlansPage() {
  const t = useTranslations("admin");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [pricesPlanId, setPricesPlanId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Plan | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin", "plans"],
    queryFn: () => api.getPage<Plan>("/admin/plans", { query: { pageSize: 100 } }),
  });

  const currencies = useQuery({
    queryKey: ["currencies", "active"],
    queryFn: async () => {
      const payload = await api.get<{ currencies?: CurrencyOption[] } | CurrencyOption[]>(
        "/currencies",
      );
      return Array.isArray(payload) ? payload : (payload.currencies ?? []);
    },
    staleTime: 5 * 60_000,
  });

  const plans = data?.items ?? [];
  // Read dialogs from the live query so they refresh after a price mutation.
  const editingPlan = plans.find((plan) => plan.id === editingPlanId) ?? null;
  const pricesPlan = plans.find((plan) => plan.id === pricesPlanId) ?? null;

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["admin", "plans"] });
  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.del(`/admin/plans/${id}`),
    onSuccess: () => {
      setDeleteTarget(null);
      toast.success(tRoot("common.saved"));
      void invalidate();
    },
    onError,
  });

  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.patch(`/admin/plans/${id}`, { isActive }),
    onSuccess: invalidate,
    onError,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("plans")}
        description={t("plansDesc")}
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="me-2 h-4 w-4" aria-hidden="true" />
            {t("addPlan")}
          </Button>
        }
      />

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {plans.map((plan) => (
            <Card key={plan.id} className={plan.isFeatured ? "border-[hsl(var(--amber)/0.5)]" : ""}>
              <CardContent className="space-y-3 p-6">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold">{plan.name}</h3>
                      {plan.isFeatured && <Badge>{t("isFeatured")}</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground">{plan.key}</p>
                  </div>
                  <Switch
                    checked={plan.isActive}
                    onCheckedChange={(next) =>
                      toggleActiveMutation.mutate({ id: plan.id, isActive: next })
                    }
                  />
                </div>

                {plan.description && (
                  <p className="text-sm text-muted-foreground">{plan.description}</p>
                )}

                <div className="flex flex-wrap gap-1">
                  {plan.features.slice(0, 5).map((feature) => {
                    const labelKey = FEATURE_LABELS.get(feature);
                    return (
                      <Badge key={feature} variant="outline" className="text-[10px]">
                        {labelKey ? tRoot(labelKey) : feature}
                      </Badge>
                    );
                  })}
                  {plan.features.length > 5 && (
                    <Badge variant="secondary" className="text-[10px]">
                      +{plan.features.length - 5}
                    </Badge>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 border-t pt-3 text-xs">
                  <div>
                    <p className="text-muted-foreground">{tRoot("planLimits.aiMonthlyRequests")}</p>
                    <p className="font-semibold tabular-nums">{plan.aiMonthlyRequests}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">{tRoot("planLimits.maxBooks")}</p>
                    <p className="font-semibold tabular-nums">{plan.maxBooks}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">{tRoot("planLimits.platformFeeBps")}</p>
                    <p className="font-semibold tabular-nums">
                      {(plan.platformFeeBps / 100).toFixed(2)}%
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">{t("trialDays")}</p>
                    <p className="font-semibold tabular-nums">{plan.trialDays}</p>
                  </div>
                </div>

                <div className="space-y-1 border-t pt-3">
                  <p className="text-xs font-semibold text-muted-foreground">{t("prices")}</p>
                  {plan.prices.length === 0 ? (
                    <p className="text-xs text-[hsl(var(--amber))]">{t("noPrices")}</p>
                  ) : (
                    plan.prices.map((price) => (
                      <div key={price.id} className="flex items-center justify-between text-xs">
                        <span>
                          {price.currencyCode} ·{" "}
                          {price.interval === "MONTH" ? t("monthly") : t("yearly")}
                          {!price.isActive && " ·"}
                        </span>
                        <span className="tabular-nums">
                          {formatCurrency(price.amountCents, price.currencyCode, locale)}
                        </span>
                      </div>
                    ))
                  )}
                </div>

                <div className="flex flex-wrap gap-2 pt-2">
                  <Button size="sm" variant="outline" onClick={() => setPricesPlanId(plan.id)}>
                    <Coins className="me-1 h-3 w-3" aria-hidden="true" />
                    {t("managePrices")}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setEditingPlanId(plan.id)}>
                    <Pencil className="me-1 h-3 w-3" aria-hidden="true" />
                    {tRoot("common.edit")}
                  </Button>
                  <Button size="sm" variant="destructive" onClick={() => setDeleteTarget(plan)}>
                    <Trash2 className="me-1 h-3 w-3" aria-hidden="true" />
                    {tRoot("common.delete")}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {(createOpen || editingPlan) && (
        <PlanFormDialog
          plan={editingPlan}
          currencies={currencies.data ?? []}
          onClose={() => {
            setCreateOpen(false);
            setEditingPlanId(null);
          }}
        />
      )}

      {pricesPlan && (
        <PlanPricesDialog
          plan={pricesPlan}
          currencies={currencies.data ?? []}
          onClose={() => setPricesPlanId(null)}
        />
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={tRoot("common.delete")}
        description={deleteTarget?.name}
        confirmLabel={tRoot("common.delete")}
        destructive
        onConfirm={async () => {
          if (deleteTarget) await deleteMutation.mutateAsync(deleteTarget.id);
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Plan create / edit
// ---------------------------------------------------------------------------

function PlanFormDialog({
  plan,
  currencies,
  onClose,
}: {
  plan: Plan | null;
  currencies: CurrencyOption[];
  onClose(): void;
}) {
  const t = useTranslations("admin");
  const tRoot = useTranslations();
  const toast = useToast();
  const queryClient = useQueryClient();
  const isEdit = Boolean(plan);

  const defaultCurrency = currencies.find((c) => c.isDefault)?.code ?? currencies[0]?.code ?? "USD";

  const [form, setForm] = useState({
    key: plan?.key ?? "",
    name: plan?.name ?? "",
    description: plan?.description ?? "",
    features: plan?.features ?? [],
    aiMonthlyRequests: plan?.aiMonthlyRequests ?? 20,
    aiMonthlyTokens: plan?.aiMonthlyTokens ?? 50_000,
    maxBooks: plan?.maxBooks ?? 1,
    maxDrafts: plan?.maxDrafts ?? 10,
    platformFeeBps: plan?.platformFeeBps ?? 2000,
    trialDays: plan?.trialDays ?? 0,
    isFeatured: plan?.isFeatured ?? false,
    isActive: plan?.isActive ?? true,
  });

  // Initial prices are only sent on create; existing plans use the prices dialog
  // because PATCH /admin/plans/{id} does not accept a prices array.
  const [seedPrices, setSeedPrices] = useState<
    Array<{ currencyCode: string; interval: BillingInterval; amount: string }>
  >([{ currencyCode: defaultCurrency, interval: "MONTH", amount: "" }]);

  const submitMutation = useMutation({
    mutationFn: () => {
      if (isEdit) {
        // Never send `key`: it is immutable and the API rejects unknown fields.
        const { key: _key, ...patch } = form;
        return api.patch(`/admin/plans/${plan!.id}`, patch);
      }
      const decimalsFor = (code: string) => currencies.find((c) => c.code === code)?.decimals ?? 2;
      return api.post("/admin/plans", {
        ...form,
        prices: seedPrices
          .filter((row) => row.amount.trim() !== "" && Number(row.amount) >= 0)
          .map((row) => ({
            currencyCode: row.currencyCode,
            interval: row.interval,
            amountCents: toMinorUnits(Number(row.amount), decimalsFor(row.currencyCode)),
          })),
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "plans"] });
      toast.success(tRoot("common.saved"));
      onClose();
    },
    onError: (error) =>
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      ),
  });

  const toggleFeature = (key: string) =>
    setForm((prev) => ({
      ...prev,
      features: prev.features.includes(key)
        ? prev.features.filter((feature) => feature !== key)
        : [...prev.features, key],
    }));

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? tRoot("common.edit") : t("addPlan")}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label={t("planKey")}
              value={form.key}
              onChange={(event) => setForm({ ...form, key: event.target.value })}
              disabled={isEdit}
            />
            <Input
              label={t("planName")}
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
          </div>

          <Textarea
            label={t("description")}
            rows={2}
            value={form.description}
            onChange={(event) => setForm({ ...form, description: event.target.value })}
          />

          <div>
            <p className="mb-2 text-sm font-medium">{t("features")}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {PLAN_FEATURE_CATALOG.map((feature) => (
                <Switch
                  key={feature.key}
                  label={tRoot(feature.labelKey)}
                  checked={form.features.includes(feature.key)}
                  onCheckedChange={() => toggleFeature(feature.key)}
                />
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label={tRoot("planLimits.aiMonthlyRequests")}
              type="number"
              value={form.aiMonthlyRequests}
              onChange={(event) =>
                setForm({ ...form, aiMonthlyRequests: Number(event.target.value) })
              }
            />
            <Input
              label={tRoot("planLimits.aiMonthlyTokens")}
              type="number"
              value={form.aiMonthlyTokens}
              onChange={(event) =>
                setForm({ ...form, aiMonthlyTokens: Number(event.target.value) })
              }
            />
            <Input
              label={tRoot("planLimits.maxBooks")}
              type="number"
              value={form.maxBooks}
              onChange={(event) => setForm({ ...form, maxBooks: Number(event.target.value) })}
            />
            <Input
              label={tRoot("planLimits.maxDrafts")}
              type="number"
              value={form.maxDrafts}
              onChange={(event) => setForm({ ...form, maxDrafts: Number(event.target.value) })}
            />
            <Input
              label={tRoot("planLimits.platformFeeBps")}
              type="number"
              value={form.platformFeeBps}
              onChange={(event) => setForm({ ...form, platformFeeBps: Number(event.target.value) })}
            />
            <Input
              label={t("trialDays")}
              type="number"
              value={form.trialDays}
              onChange={(event) => setForm({ ...form, trialDays: Number(event.target.value) })}
            />
          </div>

          {!isEdit && (
            <div className="space-y-2 border-t pt-4">
              <p className="text-sm font-medium">{t("prices")}</p>
              <p className="text-xs text-muted-foreground">{t("priceHint")}</p>
              {seedPrices.map((row, index) => (
                <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
                  <Select
                    value={row.currencyCode}
                    onValueChange={(value) =>
                      setSeedPrices((prev) =>
                        prev.map((item, i) =>
                          i === index ? { ...item, currencyCode: value } : item,
                        ),
                      )
                    }
                  >
                    <SelectTrigger aria-label={t("currency")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {currencies.map((currency) => (
                        <SelectItem key={currency.code} value={currency.code}>
                          {currency.code}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select
                    value={row.interval}
                    onValueChange={(value) =>
                      setSeedPrices((prev) =>
                        prev.map((item, i) =>
                          i === index ? { ...item, interval: value as BillingInterval } : item,
                        ),
                      )
                    }
                  >
                    <SelectTrigger aria-label={t("interval")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="MONTH">{t("monthly")}</SelectItem>
                      <SelectItem value="YEAR">{t("yearly")}</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={row.amount}
                    placeholder="0.00"
                    aria-label={t("amount")}
                    onChange={(event) =>
                      setSeedPrices((prev) =>
                        prev.map((item, i) =>
                          i === index ? { ...item, amount: event.target.value } : item,
                        ),
                      )
                    }
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={tRoot("common.delete")}
                    onClick={() => setSeedPrices((prev) => prev.filter((_, i) => i !== index))}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              ))}
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setSeedPrices((prev) => [
                    ...prev,
                    { currencyCode: defaultCurrency, interval: "MONTH", amount: "" },
                  ])
                }
              >
                <Plus className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                {t("addPrice")}
              </Button>
            </div>
          )}

          <div className="flex gap-4 border-t pt-4">
            <Switch
              label={t("isFeatured")}
              checked={form.isFeatured}
              onCheckedChange={(value) => setForm({ ...form, isFeatured: value })}
            />
            <Switch
              label={t("isActive")}
              checked={form.isActive}
              onCheckedChange={(value) => setForm({ ...form, isActive: value })}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={submitMutation.isPending}>
            {tRoot("common.cancel")}
          </Button>
          <Button onClick={() => submitMutation.mutate()} loading={submitMutation.isPending}>
            {tRoot("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Price management for an existing plan
// ---------------------------------------------------------------------------

function PlanPricesDialog({
  plan,
  currencies,
  onClose,
}: {
  plan: Plan;
  currencies: CurrencyOption[];
  onClose(): void;
}) {
  const t = useTranslations("admin");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();

  const defaultCurrency = currencies.find((c) => c.isDefault)?.code ?? currencies[0]?.code ?? "USD";
  const [currencyCode, setCurrencyCode] = useState(defaultCurrency);
  // Named to avoid shadowing window.setInterval.
  const [billingInterval, setBillingInterval] = useState<BillingInterval>("MONTH");
  const [amount, setAmount] = useState("");
  const [removeTarget, setRemoveTarget] = useState<PlanPrice | null>(null);

  const decimals = currencies.find((c) => c.code === currencyCode)?.decimals ?? 2;

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["admin", "plans"] });
  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  // PUT on the plan handles both operations: a priceId deletes, otherwise adds.
  const addMutation = useMutation({
    mutationFn: () =>
      api.put(`/admin/plans/${plan.id}`, {
        currencyCode,
        interval: billingInterval,
        amountCents: toMinorUnits(Number(amount), decimals),
      }),
    onSuccess: () => {
      setAmount("");
      toast.success(tRoot("common.saved"));
      void invalidate();
    },
    onError,
  });

  const removeMutation = useMutation({
    mutationFn: (priceId: string) => api.put(`/admin/plans/${plan.id}`, { priceId }),
    onSuccess: () => {
      setRemoveTarget(null);
      toast.success(tRoot("common.saved"));
      void invalidate();
    },
    onError,
  });

  const amountValue = Number(amount);
  const canAdd = amount.trim() !== "" && Number.isFinite(amountValue) && amountValue >= 0;

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {plan.name} — {t("prices")}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            {plan.prices.length === 0 ? (
              <p className="rounded-lg border bg-muted/30 p-4 text-sm text-muted-foreground">
                {t("noPrices")}
              </p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {plan.prices.map((price) => (
                  <li key={price.id} className="flex items-center justify-between gap-3 p-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium tabular-nums">
                        {formatCurrency(price.amountCents, price.currencyCode, locale)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {price.currencyCode} ·{" "}
                        {price.interval === "MONTH" ? t("monthly") : t("yearly")}
                      </p>
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="text-destructive"
                      aria-label={tRoot("common.delete")}
                      onClick={() => setRemoveTarget(price)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            <div className="space-y-3 border-t pt-4">
              <p className="text-sm font-medium">{t("addPrice")}</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <Select value={currencyCode} onValueChange={setCurrencyCode}>
                  <SelectTrigger label={t("currency")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {currencies.map((currency) => (
                      <SelectItem key={currency.code} value={currency.code}>
                        {currency.code} — {currency.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={billingInterval}
                  onValueChange={(value) => setBillingInterval(value as BillingInterval)}
                >
                  <SelectTrigger label={t("interval")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MONTH">{t("monthly")}</SelectItem>
                    <SelectItem value="YEAR">{t("yearly")}</SelectItem>
                  </SelectContent>
                </Select>
                <Input
                  label={t("amount")}
                  type="number"
                  min="0"
                  step={decimals === 0 ? "1" : "0.01"}
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                />
              </div>
              <Button
                className="w-full"
                onClick={() => addMutation.mutate()}
                loading={addMutation.isPending}
                disabled={!canAdd}
              >
                <Plus className="me-1.5 h-4 w-4" aria-hidden="true" />
                {t("addPrice")}
              </Button>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              {tRoot("common.cancel")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={removeTarget !== null}
        onOpenChange={(open) => !open && setRemoveTarget(null)}
        title={tRoot("common.delete")}
        description={
          removeTarget
            ? `${removeTarget.currencyCode} · ${
                removeTarget.interval === "MONTH" ? t("monthly") : t("yearly")
              }`
            : undefined
        }
        confirmLabel={tRoot("common.delete")}
        destructive
        onConfirm={async () => {
          if (removeTarget) await removeMutation.mutateAsync(removeTarget.id);
        }}
      />
    </>
  );
}
