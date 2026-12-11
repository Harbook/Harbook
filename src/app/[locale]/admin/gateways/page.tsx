"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Plus, Star, Trash2 } from "lucide-react";
import { api } from "@/lib/api-client";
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
  Skeleton,
  Switch,
} from "@/components/ui";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/shared/error-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { GatewayForm, type GatewayFormValues } from "@/components/admin/gateway-form";
import { useToast } from "@/hooks/use-toast";
import { ApiClientError } from "@/lib/api-client";
import { GatewayEndpoints } from "@/components/admin/gateway-endpoints";

interface GatewayRow {
  id: string;
  key: string;
  adapter: string;
  name: string;
  description: string | null;
  logoUrl: string | null;
  mode: string;
  isEnabled: boolean;
  isFeatured: boolean;
  isDefault: boolean;
  supportsPayments: boolean;
  supportsPayouts: boolean;
  hasCredentials: boolean;
  publicConfig: Record<string, unknown>;
}

interface AdapterInfo {
  key: string;
  name: string;
}

export default function AdminGatewaysPage() {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GatewayRow | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin", "gateways"],
    queryFn: () =>
      api.get<{ gateways: GatewayRow[]; adapters: AdapterInfo[] }>("/admin/payment-gateways"),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["admin", "gateways"] });
  const onError = (error: unknown) =>
    toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined);

  const createMutation = useMutation({
    mutationFn: (values: GatewayFormValues) => api.post("/admin/payment-gateways", values),
    onSuccess: () => {
      setCreateOpen(false);
      toast.success(tCommon("saved"));
      void invalidate();
    },
    onError,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.del(`/admin/payment-gateways/${id}`),
    onSuccess: () => {
      setDeleteTarget(null);
      toast.success(tCommon("saved"));
      void invalidate();
    },
    onError,
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isEnabled }: { id: string; isEnabled: boolean }) =>
      api.patch(`/admin/payment-gateways/${id}`, { isEnabled }),
    onSuccess: invalidate,
    onError,
  });

  const makeDefaultMutation = useMutation({
    mutationFn: (gatewayKey: string) =>
      api.patch("/admin/settings", { defaultGatewayKey: gatewayKey, checkoutEnabled: true }),
    onSuccess: () => {
      toast.success(t("settingsSaved"));
      void invalidate();
      void queryClient.invalidateQueries({ queryKey: ["admin", "settings"] });
    },
    onError,
  });

  if (isError) return <ErrorState onRetry={() => void refetch()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("gateways")}
        description={t("gatewaysDesc")}
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="me-2 h-4 w-4" aria-hidden="true" />
            {t("addGateway")}
          </Button>
        }
      />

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
      ) : (data?.gateways.length ?? 0) === 0 ? (
        <Card>
          <CardContent className="space-y-3 p-10 text-center">
            <p className="text-sm text-muted-foreground">{t("noCredentials")}</p>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="me-2 h-4 w-4" aria-hidden="true" />
              {t("addGateway")}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {data!.gateways.map((gateway) => (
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
                      {gateway.key} · {gateway.adapter} · {gateway.mode}
                    </p>
                  </div>
                  <Switch
                    checked={gateway.isEnabled}
                    onCheckedChange={(next) =>
                      toggleMutation.mutate({ id: gateway.id, isEnabled: next })
                    }
                  />
                </div>

                {gateway.description && (
                  <p className="text-sm text-muted-foreground">{gateway.description}</p>
                )}

                <div className="flex flex-wrap gap-1">
                  {gateway.supportsPayments && <Badge variant="outline">{t("payments")}</Badge>}
                  {gateway.supportsPayouts && <Badge variant="outline">{t("payouts")}</Badge>}
                  <Badge variant={gateway.hasCredentials ? "success" : "warning"}>
                    {gateway.hasCredentials ? t("credentialsSet") : t("noCredentials")}
                  </Badge>
                </div>

                <div className="flex flex-wrap gap-2 pt-2">
                  <Button size="sm" variant="outline" onClick={() => setEditingId(gateway.id)}>
                    {t("credentials")}
                  </Button>
                  {!gateway.isDefault && gateway.hasCredentials && gateway.isEnabled && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => makeDefaultMutation.mutate(gateway.key)}
                      loading={makeDefaultMutation.isPending}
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

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("addGateway")}</DialogTitle>
          </DialogHeader>
          <GatewayForm
            adapters={data?.adapters ?? []}
            onSubmit={(values) => createMutation.mutateAsync(values)}
            onCancel={() => setCreateOpen(false)}
            loading={createMutation.isPending}
          />
        </DialogContent>
      </Dialog>

      {editingId && (
        <GatewayCredentialsDialog gatewayId={editingId} onClose={() => setEditingId(null)} />
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={tCommon("delete")}
        description={deleteTarget?.name}
        confirmLabel={tCommon("delete")}
        destructive
        onConfirm={async () => {
          if (deleteTarget) await deleteMutation.mutateAsync(deleteTarget.id);
        }}
      />
    </div>
  );
}

function GatewayCredentialsDialog({ gatewayId, onClose }: { gatewayId: string; onClose(): void }) {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["admin", "gateways", gatewayId],
    queryFn: () =>
      api
        .get<{
          gateway: GatewayRow & {
            capabilities?: {
              credentialFields: Array<{
                key: string;
                label: string;
                secret: boolean;
                required: boolean;
                hint?: string;
              }>;
              publicConfigFields: Array<{ key: string; label: string; hint?: string }>;
            };
            credentialsPreview: Record<string, string>;
          };
        }>(`/admin/payment-gateways/${gatewayId}`)
        .then((d) => d.gateway),
  });

  const [credentials, setCredentials] = useState<Record<string, string>>({});
  const [publicConfig, setPublicConfig] = useState<Record<string, string>>({});

  const saveMutation = useMutation({
    mutationFn: async () => {
      const filled = Object.fromEntries(
        Object.entries(credentials).filter(([, value]) => value.trim() !== ""),
      );
      if (Object.keys(filled).length > 0) {
        await api.post(`/admin/payment-gateways/${gatewayId}/credentials`, { credentials: filled });
      }
      const publicFilled = Object.fromEntries(
        Object.entries(publicConfig).filter(([, value]) => value.trim() !== ""),
      );
      if (Object.keys(publicFilled).length > 0) {
        await api.patch(`/admin/payment-gateways/${gatewayId}`, {
          publicConfig: { ...(data?.publicConfig ?? {}), ...publicFilled },
        });
      }
    },
    onSuccess: () => {
      toast.success(tCommon("saved"));
      void queryClient.invalidateQueries({ queryKey: ["admin", "gateways"] });
      onClose();
    },
    onError: (error) =>
      toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {data?.name ?? t("credentials")} — {t("credentials")}
          </DialogTitle>
        </DialogHeader>

        {isLoading || !data ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <div className="space-y-5">
            <GatewayEndpoints gatewayKey={data.key} adapter={data.adapter} />
            <div className="space-y-3">
              {(data.capabilities?.credentialFields ?? []).map((field) => (
                <Input
                  key={field.key}
                  label={`${field.label}${field.required ? " *" : ""}`}
                  hint={field.hint}
                  type={field.secret ? "password" : "text"}
                  value={credentials[field.key] ?? ""}
                  placeholder={data.credentialsPreview[field.key] ?? ""}
                  onChange={(event) =>
                    setCredentials((prev) => ({ ...prev, [field.key]: event.target.value }))
                  }
                  autoComplete="off"
                />
              ))}
            </div>

            {(data.capabilities?.publicConfigFields ?? []).length > 0 && (
              <div className="space-y-3 border-t pt-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {t("displayName")}
                </p>
                {data.capabilities!.publicConfigFields.map((field) => (
                  <Input
                    key={field.key}
                    label={field.label}
                    hint={field.hint}
                    value={publicConfig[field.key] ?? ""}
                    placeholder={String(data.publicConfig?.[field.key] ?? "")}
                    onChange={(event) =>
                      setPublicConfig((prev) => ({ ...prev, [field.key]: event.target.value }))
                    }
                  />
                ))}
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saveMutation.isPending}>
            {tCommon("cancel")}
          </Button>
          <Button
            onClick={() => saveMutation.mutate()}
            loading={saveMutation.isPending}
            disabled={isLoading}
          >
            {t("saveCredentials")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
