"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button, Input, Switch, Textarea } from "@/components/ui";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export interface GatewayFormValues {
  key: string;
  slug: string;
  adapter: string;
  name: string;
  description?: string | null;
  logoUrl?: string | null;
  mode: "SANDBOX" | "LIVE";
  isEnabled: boolean;
}

interface GatewayFormProps {
  adapters: Array<{ key: string; name: string }>;
  onSubmit(values: GatewayFormValues): Promise<unknown>;
  onCancel(): void;
  loading?: boolean;
}

export function GatewayForm({ adapters, onSubmit, onCancel, loading }: GatewayFormProps) {
  const t = useTranslations("admin");
  const [values, setValues] = useState<GatewayFormValues>({
    key: "",
    slug: "",
    adapter: adapters[0]?.key ?? "",
    name: "",
    description: "",
    logoUrl: "",
    mode: "SANDBOX",
    isEnabled: false,
  });
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    try {
      await onSubmit({
        ...values,
        slug: values.slug || values.key,
        description: values.description?.trim() || null,
        logoUrl: values.logoUrl?.trim() || null,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    }
  };

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          label={t("gatewayKey")}
          value={values.key}
          onChange={(e) =>
            setValues({ ...values, key: e.target.value, slug: values.slug || e.target.value })
          }
          placeholder="stripe-eu, paytabs-sa"
        />
        <Input
          label={t("displayName")}
          value={values.name}
          onChange={(e) => setValues({ ...values, name: e.target.value })}
          placeholder="Stripe EU"
        />
      </div>

      <Select value={values.adapter} onValueChange={(v) => setValues({ ...values, adapter: v })}>
        <SelectTrigger label={t("adapter")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {adapters.map((a) => (
            <SelectItem key={a.key} value={a.key}>
              {a.name} ({a.key})
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Input
        label={t("logoUrl")}
        value={values.logoUrl ?? ""}
        onChange={(e) => setValues({ ...values, logoUrl: e.target.value })}
        placeholder="https://..."
      />

      <Textarea
        label={t("description")}
        rows={2}
        value={values.description ?? ""}
        onChange={(e) => setValues({ ...values, description: e.target.value })}
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <Select
          value={values.mode}
          onValueChange={(v) => setValues({ ...values, mode: v as "SANDBOX" | "LIVE" })}
        >
          <SelectTrigger label={t("mode")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="SANDBOX">Sandbox / Test</SelectItem>
            <SelectItem value="LIVE">Live / Production</SelectItem>
          </SelectContent>
        </Select>
        <Switch
          label={t("enabled")}
          checked={values.isEnabled}
          onCheckedChange={(v) => setValues({ ...values, isEnabled: v })}
        />
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button variant="outline" onClick={onCancel} disabled={loading}>
          {t("cancel") ?? "Cancel"}
        </Button>
        <Button onClick={submit} loading={loading}>
          {t("create")}
        </Button>
      </div>
    </div>
  );
}
