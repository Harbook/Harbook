"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Plus, Trash2, Pencil } from "lucide-react";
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
import { PageHeader } from "@/components/shared/page-header";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/format";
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

export default function AdminPlansPage() {
  const t = useTranslations("admin");
  const tFeatures = useTranslations("planFeatures");
  const tRoot = useTranslations();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<Plan | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin", "plans"],
    queryFn: () => api.getPage<Plan>("/admin/plans", { query: { pageSize: 100 } }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.del(`/admin/plans/${id}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "plans"] });
      toast.success(tRoot("common.delete"));
    },
    onError: (error) => {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.patch(`/admin/plans/${id}`, { isActive }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["admin", "plans"] }),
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
          {(data?.items ?? []).map((plan) => (
            <Card key={plan.id} className={plan.isFeatured ? "border-[hsl(var(--amber)/0.5)]" : ""}>
              <CardContent className="space-y-3 p-6">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold">{plan.name}</h3>
                      {plan.isFeatured && <Badge className="gap-1">⭐ {t("isFeatured")}</Badge>}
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
                  {plan.features.slice(0, 5).map((f) => (
                    <Badge key={f} variant="outline" className="text-[10px]">
                      {tFeatures(f as never)}
                    </Badge>
                  ))}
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
                    <p className="text-muted-foreground">Trial</p>
                    <p className="font-semibold tabular-nums">{plan.trialDays}d</p>
                  </div>
                </div>

                <div className="space-y-1 border-t pt-3">
                  <p className="text-xs font-semibold text-muted-foreground">{t("prices")}</p>
                  {plan.prices.length === 0 ? (
                    <p className="text-xs text-muted-foreground">{tRoot("common.comingSoon")}</p>
                  ) : (
                    plan.prices.map((p) => (
                      <div key={p.id} className="flex items-center justify-between text-xs">
                        <span>
                          {p.currencyCode} · {p.interval === "MONTH" ? t("monthly") : t("yearly")}
                        </span>
                        <span className="tabular-nums">
                          {formatCurrency(p.amountCents, p.currencyCode)}
                        </span>
                      </div>
                    ))
                  )}
                </div>

                <div className="flex gap-2 pt-2">
                  <Button size="sm" variant="outline" onClick={() => setEditingPlan(plan)}>
                    <Pencil className="me-1 h-3 w-3" aria-hidden="true" />
                    {tRoot("common.edit")}
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => {
                      if (confirm(t("confirmDelete"))) deleteMutation.mutate(plan.id);
                    }}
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

      {(createOpen || editingPlan) && (
        <PlanFormDialog
          plan={editingPlan}
          onClose={() => {
            setCreateOpen(false);
            setEditingPlan(null);
          }}
        />
      )}
    </div>
  );
}

function PlanFormDialog({ plan, onClose }: { plan: Plan | null; onClose: () => void }) {
  const t = useTranslations("admin");
  const tFeatures = useTranslations("planFeatures");
  const tRoot = useTranslations();
  const toast = useToast();
  const queryClient = useQueryClient();
  const isEdit = !!plan;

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

  const submitMutation = useMutation({
    mutationFn: () =>
      isEdit ? api.patch(`/admin/plans/${plan!.id}`, form) : api.post("/admin/plans", form),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "plans"] });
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

  const toggleFeature = (key: string) => {
    setForm((prev) => ({
      ...prev,
      features: prev.features.includes(key)
        ? prev.features.filter((f) => f !== key)
        : [...prev.features, key],
    }));
  };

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
              onChange={(e) => setForm({ ...form, key: e.target.value })}
              disabled={isEdit}
            />
            <Input
              label={t("planName")}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>

          <Textarea
            label={t("description")}
            rows={2}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />

          <div>
            <p className="mb-2 text-sm font-medium">{t("features")}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {PLAN_FEATURE_CATALOG.map((feature) => (
                <Switch
                  key={feature.key}
                  label={tFeatures(feature.labelKey as never)}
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
              onChange={(e) => setForm({ ...form, aiMonthlyRequests: Number(e.target.value) })}
            />
            <Input
              label={tRoot("planLimits.aiMonthlyTokens")}
              type="number"
              value={form.aiMonthlyTokens}
              onChange={(e) => setForm({ ...form, aiMonthlyTokens: Number(e.target.value) })}
            />
            <Input
              label={tRoot("planLimits.maxBooks")}
              type="number"
              value={form.maxBooks}
              onChange={(e) => setForm({ ...form, maxBooks: Number(e.target.value) })}
            />
            <Input
              label={tRoot("planLimits.maxDrafts")}
              type="number"
              value={form.maxDrafts}
              onChange={(e) => setForm({ ...form, maxDrafts: Number(e.target.value) })}
            />
            <Input
              label={tRoot("planLimits.platformFeeBps")}
              type="number"
              value={form.platformFeeBps}
              onChange={(e) => setForm({ ...form, platformFeeBps: Number(e.target.value) })}
            />
            <Input
              label="Trial days"
              type="number"
              value={form.trialDays}
              onChange={(e) => setForm({ ...form, trialDays: Number(e.target.value) })}
            />
          </div>

          <div className="flex gap-4">
            <Switch
              label={t("isFeatured")}
              checked={form.isFeatured}
              onCheckedChange={(v) => setForm({ ...form, isFeatured: v })}
            />
            <Switch
              label={t("isActive")}
              checked={form.isActive}
              onCheckedChange={(v) => setForm({ ...form, isActive: v })}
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
