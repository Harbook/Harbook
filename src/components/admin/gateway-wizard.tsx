"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CreditCard,
  KeyRound,
  Layers,
  Percent,
  Save,
  Settings2,
  ShieldCheck,
  Webhook,
} from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ADAPTER_EVENTS, GatewayEndpoints } from "@/components/admin/gateway-endpoints";

/* ----------------------------- Types ----------------------------- */

export interface AdapterField {
  key: string;
  label: string;
  secret?: boolean;
  required?: boolean;
  hint?: string;
}

export interface AdapterInfo {
  key: string;
  name: string;
  capabilities: {
    payments: boolean;
    payouts: boolean;
    subscriptions: boolean;
    credentialFields: AdapterField[];
    publicConfigFields: Array<{ key: string; label: string; hint?: string }>;
    /** CHANGE (dynamic-gateways): mirrors AdapterCapabilities.webhookEvents. */
    webhookEvents?: string[];
  };
}

export interface GatewayRecord {
  id: string;
  key: string;
  slug: string;
  adapter: string;
  name: string;
  logoUrl: string | null;
  description: string | null;
  docsUrl: string | null;
  mode: string;
  isEnabled: boolean;
  isFeatured: boolean;
  isDefault: boolean;
  supportsPayments: boolean;
  supportsPayouts: boolean;
  supportsSubscriptions: boolean;
  feeType: string;
  feeFixedCents: number;
  feePercentBps: number;
  feeCurrencyCode: string | null;
  supportedCurrencies: string[];
  hasCredentials: boolean;
  publicConfig: Record<string, unknown>;
  sortOrder: number;
  webhookEnabled: boolean;
  webhookEvents: string[];
  minAmountCents: number | null;
  maxAmountCents: number | null;
  credentialsPreview?: Record<string, string>;
  capabilities?: AdapterInfo["capabilities"];
  lastTestStatus?: "ok" | "failed" | null;
}

interface CurrencyOption {
  code: string;
  name: string;
  symbol: string;
  decimals: number;
  isDefault: boolean;
}

type FeeType = "FREE" | "FIXED" | "PERCENT" | "FIXED_PLUS_PERCENT";
type Mode = "SANDBOX" | "LIVE";

export interface GatewayWizardProps {
  adapters: AdapterInfo[];
  /** Present in edit mode. */
  gateway?: GatewayRecord | null;
  onSaved(): void;
  onCancel(): void;
}

/* ----------------------------- Helpers ----------------------------- */

/** Keys whose value must be a JSON object rather than a plain string. */
const OBJECT_FIELDS = /(mappings|headers|extraparams)/i;
/** Keys whose value is JSON *text* (the adapters JSON.parse it themselves). */
const TEMPLATE_FIELDS = /template$/i;

const ENUM_OPTIONS: Record<string, string[]> = {
  authType: ["none", "bearer", "basic", "header", "query"],
  httpMethod: ["POST", "GET", "PUT"],
  bodyFormat: ["json", "form"],
  signatureAlgorithm: ["sha256", "sha512", "sha1"],
};

function isJsonField(key: string): boolean {
  return OBJECT_FIELDS.test(key) || TEMPLATE_FIELDS.test(key);
}

/** Mirrors calcGatewayFee() on the server so the preview is trustworthy. */
function previewFee(
  amountCents: number,
  feeType: FeeType,
  fixedCents: number,
  percentBps: number,
  feeCurrency: string | null,
  orderCurrency: string,
): { fee: number; fixedSkipped: boolean } {
  if (amountCents <= 0 || feeType === "FREE") return { fee: 0, fixedSkipped: false };

  const usesFixed = feeType === "FIXED" || feeType === "FIXED_PLUS_PERCENT";
  const usesPercent = feeType === "PERCENT" || feeType === "FIXED_PLUS_PERCENT";

  let fixed = 0;
  let fixedSkipped = false;
  if (usesFixed) {
    const same = !feeCurrency || feeCurrency.toUpperCase() === orderCurrency.toUpperCase();
    if (same) fixed = Math.max(0, Math.round(fixedCents));
    else fixedSkipped = true;
  }

  const bps = Math.min(Math.max(0, percentBps), 10_000);
  const percent = usesPercent ? Math.round((amountCents * bps) / 10_000) : 0;
  return { fee: Math.min(amountCents, fixed + percent), fixedSkipped };
}

/** Stringify a stored public-config value for editing. */
function toEditable(value: unknown): string {
  if (value === null || value === undefined) return "";
  return typeof value === "object" ? JSON.stringify(value, null, 2) : String(value);
}

/* ----------------------------- Small building blocks ----------------------------- */

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3 rounded-lg border bg-card/40 p-4">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {hint && <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function ChipInput({
  values,
  onChange,
  placeholder,
  addLabel,
  uppercase = true,
}: {
  values: string[];
  onChange(next: string[]): void;
  placeholder: string;
  addLabel: string;
  uppercase?: boolean;
}) {
  const [draft, setDraft] = useState("");

  const add = () => {
    const raw = draft.trim();
    if (!raw) return;
    const value = uppercase ? raw.toUpperCase() : raw;
    if (!values.includes(value)) onChange([...values, value]);
    setDraft("");
  };

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={placeholder}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              add();
            }
          }}
        />
        <Button type="button" variant="outline" onClick={add}>
          {addLabel}
        </Button>
      </div>
      {values.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {values.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => onChange(values.filter((item) => item !== value))}
              className="rounded-full border bg-background px-2.5 py-1 text-[11px] font-medium transition-colors hover:border-destructive hover:text-destructive"
            >
              {value} ×
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ----------------------------- Wizard ----------------------------- */

export function GatewayWizard({ adapters, gateway, onSaved, onCancel }: GatewayWizardProps) {
  const t = useTranslations("gatewayConsole");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const toast = useToast();
  const isEdit = Boolean(gateway);

  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Basic
  const [key, setKey] = useState(gateway?.key ?? "");
  const [slug, setSlug] = useState(gateway?.slug ?? "");
  const [name, setName] = useState(gateway?.name ?? "");
  const [adapter, setAdapter] = useState(gateway?.adapter ?? adapters[0]?.key ?? "");
  const [description, setDescription] = useState(gateway?.description ?? "");
  const [logoUrl, setLogoUrl] = useState(gateway?.logoUrl ?? "");
  const [docsUrl, setDocsUrl] = useState(gateway?.docsUrl ?? "");
  const [mode, setMode] = useState<Mode>((gateway?.mode as Mode) ?? "SANDBOX");
  const [isEnabled, setIsEnabled] = useState(gateway?.isEnabled ?? false);
  const [isFeatured, setIsFeatured] = useState(gateway?.isFeatured ?? false);
  const [sortOrder, setSortOrder] = useState(String(gateway?.sortOrder ?? 0));

  // Capabilities
  const selectedAdapter = useMemo(
    () => adapters.find((item) => item.key === adapter),
    [adapters, adapter],
  );
  const caps = selectedAdapter?.capabilities ?? gateway?.capabilities;
  const [supportsPayments, setSupportsPayments] = useState(
    gateway?.supportsPayments ?? caps?.payments ?? true,
  );
  const [supportsPayouts, setSupportsPayouts] = useState(
    gateway?.supportsPayouts ?? caps?.payouts ?? false,
  );
  const [supportsSubscriptions, setSupportsSubscriptions] = useState(
    gateway?.supportsSubscriptions ?? caps?.subscriptions ?? false,
  );
  const [currencies, setCurrencies] = useState<string[]>(gateway?.supportedCurrencies ?? []);
  const [minAmount, setMinAmount] = useState(
    gateway?.minAmountCents != null ? String(gateway.minAmountCents) : "",
  );
  const [maxAmount, setMaxAmount] = useState(
    gateway?.maxAmountCents != null ? String(gateway.maxAmountCents) : "",
  );

  // Fees
  const [feeType, setFeeType] = useState<FeeType>((gateway?.feeType as FeeType) ?? "FREE");
  const [fixedCents, setFixedCents] = useState(String(gateway?.feeFixedCents ?? 0));
  const [percentRate, setPercentRate] = useState(String((gateway?.feePercentBps ?? 0) / 100));
  const [feeCurrency, setFeeCurrency] = useState(gateway?.feeCurrencyCode ?? "");
  const [previewAmount, setPreviewAmount] = useState("10000");

  // Dynamic fields
  const [credentials, setCredentials] = useState<Record<string, string>>({});
  const [publicConfig, setPublicConfig] = useState<Record<string, string>>(() => {
    const source = gateway?.publicConfig ?? {};
    return Object.fromEntries(
      Object.keys(source).map((field) => [field, toEditable(source[field])]),
    );
  });

  // Webhook
  const [webhookEnabled, setWebhookEnabled] = useState(gateway?.webhookEnabled ?? true);
  const [webhookEvents, setWebhookEvents] = useState<string[]>(
    gateway?.webhookEvents?.length ? gateway.webhookEvents : (ADAPTER_EVENTS[adapter] ?? []),
  );
  // Custom events are committed through <ChipInput>, which owns its own draft
  // state. The wizard only holds the final list, so no local input state here.

  const currencyOptions = useQuery({
    queryKey: ["currencies", "active"],
    queryFn: async () => {
      const data = await api.get<{ currencies?: CurrencyOption[] } | CurrencyOption[]>(
        "/currencies",
      );
      return Array.isArray(data) ? data : (data.currencies ?? []);
    },
    staleTime: 5 * 60_000,
  });

  const steps = [
    { id: "basic", label: t("stepBasic"), icon: Settings2 },
    { id: "capabilities", label: t("stepCapabilities"), icon: Layers },
    { id: "fees", label: t("stepFees"), icon: Percent },
    { id: "credentials", label: t("stepCredentials"), icon: KeyRound },
    { id: "public", label: t("stepPublic"), icon: CreditCard },
    { id: "webhook", label: t("stepWebhook"), icon: Webhook },
    { id: "review", label: t("stepReview"), icon: ShieldCheck },
  ] as const;

  const orderCurrency = currencies[0] ?? feeCurrency ?? "USD";
  const fee = previewFee(
    Number(previewAmount) || 0,
    feeType,
    Number(fixedCents) || 0,
    Math.round((Number(percentRate) || 0) * 100),
    feeCurrency || null,
    orderCurrency,
  );

  /** Validate a single dynamic JSON field. Returns an error message or null. */
  const jsonError = (field: string, raw: string): string | null => {
    if (!raw.trim()) return null;
    if (!isJsonField(field)) return null;
    try {
      const parsed = JSON.parse(raw);
      if (
        OBJECT_FIELDS.test(field) &&
        (typeof parsed !== "object" || parsed === null || Array.isArray(parsed))
      ) {
        return t("invalidJsonObject");
      }
      return null;
    } catch {
      return t("invalidJson");
    }
  };

  const validate = (): string | null => {
    if (!isEdit && !/^[a-z0-9][a-z0-9-_]{1,38}[a-z0-9]$/.test(key)) return t("errKey");
    if (!name.trim()) return t("errName");
    if (!adapter) return t("errAdapter");
    if (minAmount && maxAmount && Number(maxAmount) < Number(minAmount)) return t("errAmounts");

    for (const [field, raw] of Object.entries(credentials)) {
      const message = jsonError(field, raw);
      if (message) return `${field}: ${message}`;
    }
    for (const [field, raw] of Object.entries(publicConfig)) {
      const message = jsonError(field, raw);
      if (message) return `${field}: ${message}`;
    }
    return null;
  };

  /** Turn the raw string map into the typed payload the adapters expect. */
  const normalize = (source: Record<string, string>): Record<string, unknown> => {
    const output: Record<string, unknown> = {};
    for (const [field, raw] of Object.entries(source)) {
      const value = raw.trim();
      if (!value) continue;
      if (TEMPLATE_FIELDS.test(field)) output[field] = value;
      else if (OBJECT_FIELDS.test(field)) output[field] = JSON.parse(value);
      else output[field] = value;
    }
    return output;
  };

  const save = async () => {
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const payload = {
        name: name.trim(),
        logoUrl: logoUrl.trim() || null,
        description: description.trim() || null,
        docsUrl: docsUrl.trim() || null,
        mode,
        isEnabled,
        isFeatured,
        supportsPayments,
        supportsPayouts,
        supportsSubscriptions,
        feeType,
        feeFixedCents: Number(fixedCents) || 0,
        feePercentBps: Math.round((Number(percentRate) || 0) * 100),
        feeCurrencyCode: feeCurrency || null,
        supportedCurrencies: currencies,
        publicConfig: normalize(publicConfig),
        sortOrder: Number(sortOrder) || 0,
        webhookEnabled,
        webhookEvents,
        minAmountCents: minAmount ? Number(minAmount) : null,
        maxAmountCents: maxAmount ? Number(maxAmount) : null,
      };

      let id = gateway?.id;
      if (id) {
        await api.patch(`/admin/payment-gateways/${id}`, payload);
      } else {
        const created = await api.post<{ gateway: { id: string } }>("/admin/payment-gateways", {
          ...payload,
          key,
          slug: slug.trim() || key,
          adapter,
        });
        id = created.gateway.id;
      }

      const credentialPayload = normalize(credentials);
      if (Object.keys(credentialPayload).length > 0) {
        await api.post(`/admin/payment-gateways/${id}/credentials`, {
          credentials: credentialPayload,
          merge: isEdit,
        });
      }

      toast.success(isEdit ? t("updated") : t("created"));
      onSaved();
    } catch (caught) {
      const message = caught instanceof ApiClientError ? caught.message : t("errSave");
      setError(message);
      toast.error(t("errSave"), message);
    } finally {
      setSaving(false);
    }
  };

  /** Renders one adapter-declared field with the right control + hints. */
  const renderDynamicField = (
    field: AdapterField,
    source: Record<string, string>,
    setter: React.Dispatch<React.SetStateAction<Record<string, string>>>,
    preview?: string,
  ) => {
    const value = source[field.key] ?? "";
    const set = (next: string) => setter((prev) => ({ ...prev, [field.key]: next }));
    const message = jsonError(field.key, value);
    const label = `${field.label}${field.required ? " *" : ""}`;
    const options = ENUM_OPTIONS[field.key];

    if (options) {
      return (
        <Select key={field.key} value={value || options[0]} onValueChange={set}>
          <SelectTrigger label={label}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    }

    if (isJsonField(field.key)) {
      return (
        <div key={field.key} className="space-y-1">
          <Textarea
            label={label}
            hint={field.hint}
            rows={5}
            value={value}
            placeholder={preview}
            onChange={(event) => set(event.target.value)}
            className="font-mono text-xs"
          />
          {message && <p className="text-xs text-destructive">{message}</p>}
        </div>
      );
    }

    return (
      <Input
        key={field.key}
        label={label}
        hint={field.hint}
        type={field.secret ? "password" : "text"}
        value={value}
        placeholder={preview}
        onChange={(event) => set(event.target.value)}
        autoComplete="off"
      />
    );
  };

  const renderStep = () => {
    switch (steps[step].id) {
      case "basic":
        return (
          <div className="space-y-4">
            <Section title={t("stepBasic")} hint={t("basicHint")}>
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label={t("key")}
                  hint={t("keyHint")}
                  value={key}
                  disabled={isEdit}
                  onChange={(event) => {
                    setKey(event.target.value);
                    if (!slug) setSlug(event.target.value);
                  }}
                  placeholder="paymob-eg"
                />
                <Input
                  label={t("slug")}
                  hint={t("slugHint")}
                  value={slug}
                  disabled={isEdit}
                  onChange={(event) => setSlug(event.target.value)}
                />
              </div>

              <Input
                label={t("name")}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={t("namePlaceholder")}
              />

              <div>
                <p className="mb-2 text-sm font-medium">{t("adapter")}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {adapters.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      disabled={isEdit}
                      onClick={() => {
                        setAdapter(item.key);
                        setSupportsPayments(item.capabilities.payments);
                        setSupportsPayouts(item.capabilities.payouts);
                        setSupportsSubscriptions(item.capabilities.subscriptions);
                        setWebhookEvents(ADAPTER_EVENTS[item.key] ?? []);
                      }}
                      className={cn(
                        "rounded-lg border p-3 text-start transition-colors disabled:opacity-60",
                        adapter === item.key ? "border-primary bg-primary/5" : "hover:bg-accent",
                      )}
                    >
                      <p className="text-sm font-semibold">{item.name}</p>
                      <p className="font-mono text-[11px] text-muted-foreground">{item.key}</p>
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{t("adapterHint")}</p>
              </div>

              <Textarea
                label={t("description")}
                rows={2}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />

              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label={t("logoUrl")}
                  value={logoUrl}
                  onChange={(event) => setLogoUrl(event.target.value)}
                  placeholder="https://…"
                />
                <Input
                  label={t("docsUrl")}
                  value={docsUrl}
                  onChange={(event) => setDocsUrl(event.target.value)}
                  placeholder="https://…"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Select value={mode} onValueChange={(value) => setMode(value as Mode)}>
                  <SelectTrigger label={t("mode")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SANDBOX">{t("sandbox")}</SelectItem>
                    <SelectItem value="LIVE">{t("live")}</SelectItem>
                  </SelectContent>
                </Select>
                <Input
                  label={t("sortOrder")}
                  type="number"
                  min={0}
                  value={sortOrder}
                  onChange={(event) => setSortOrder(event.target.value)}
                />
              </div>

              <Switch
                label={t("enabled")}
                description={t("enabledHint")}
                checked={isEnabled}
                onCheckedChange={setIsEnabled}
              />
              <Switch
                label={t("featured")}
                description={t("featuredHint")}
                checked={isFeatured}
                onCheckedChange={setIsFeatured}
              />
            </Section>
          </div>
        );

      case "capabilities":
        return (
          <Section title={t("stepCapabilities")} hint={t("capabilitiesHint")}>
            <Switch
              label={t("payments")}
              description={caps?.payments ? t("paymentsHint") : t("notSupported")}
              checked={supportsPayments}
              onCheckedChange={setSupportsPayments}
            />
            <Switch
              label={t("payouts")}
              description={caps?.payouts ? t("payoutsHint") : t("notSupported")}
              checked={supportsPayouts}
              onCheckedChange={setSupportsPayouts}
            />
            <Switch
              label={t("subscriptions")}
              description={caps?.subscriptions ? t("subscriptionsHint") : t("notSupported")}
              checked={supportsSubscriptions}
              onCheckedChange={setSupportsSubscriptions}
            />

            <div className="border-t pt-3">
              <p className="mb-1 text-sm font-medium">{t("currencies")}</p>
              <p className="mb-2 text-xs text-muted-foreground">{t("currenciesHint")}</p>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {(currencyOptions.data ?? []).map((currency) => (
                  <button
                    key={currency.code}
                    type="button"
                    onClick={() =>
                      setCurrencies((prev) =>
                        prev.includes(currency.code)
                          ? prev.filter((code) => code !== currency.code)
                          : [...prev, currency.code],
                      )
                    }
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors",
                      currencies.includes(currency.code)
                        ? "border-primary bg-primary/10 text-primary"
                        : "text-muted-foreground",
                    )}
                  >
                    {currency.code}
                  </button>
                ))}
              </div>
              <ChipInput
                values={currencies}
                onChange={setCurrencies}
                placeholder="EGP"
                addLabel={t("addEvent")}
              />
            </div>

            <div className="grid gap-3 border-t pt-3 sm:grid-cols-2">
              <Input
                label={t("minAmount")}
                hint={t("amountHint")}
                type="number"
                min={0}
                value={minAmount}
                onChange={(event) => setMinAmount(event.target.value)}
              />
              <Input
                label={t("maxAmount")}
                hint={t("amountHint")}
                type="number"
                min={0}
                value={maxAmount}
                onChange={(event) => setMaxAmount(event.target.value)}
              />
            </div>
          </Section>
        );

      case "fees":
        return (
          <Section title={t("stepFees")} hint={t("feesHint")}>
            <div className="grid gap-2 sm:grid-cols-2">
              {(["FREE", "FIXED", "PERCENT", "FIXED_PLUS_PERCENT"] as FeeType[]).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setFeeType(option)}
                  className={cn(
                    "rounded-lg border p-3 text-start text-sm font-medium transition-colors",
                    feeType === option ? "border-primary bg-primary/5" : "hover:bg-accent",
                  )}
                >
                  {option === "FREE" && t("feeFree")}
                  {option === "FIXED" && t("feeFixed")}
                  {option === "PERCENT" && t("feePercent")}
                  {option === "FIXED_PLUS_PERCENT" && t("feeMixed")}
                </button>
              ))}
            </div>

            {(feeType === "FIXED" || feeType === "FIXED_PLUS_PERCENT") && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label={t("fixedCents")}
                  type="number"
                  min={0}
                  value={fixedCents}
                  onChange={(event) => setFixedCents(event.target.value)}
                />
                <Select
                  value={feeCurrency || "none"}
                  onValueChange={(value) => setFeeCurrency(value === "none" ? "" : value)}
                >
                  <SelectTrigger label={t("feeCurrency")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{tCommon("none")}</SelectItem>
                    {(currencyOptions.data ?? []).map((currency) => (
                      <SelectItem key={currency.code} value={currency.code}>
                        {currency.code} — {currency.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {(feeType === "PERCENT" || feeType === "FIXED_PLUS_PERCENT") && (
              <Input
                label={t("percentRate")}
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={percentRate}
                onChange={(event) => setPercentRate(event.target.value)}
              />
            )}

            <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {t("feePreview")}
              </p>
              <Input
                label={t("previewAmount")}
                type="number"
                min={0}
                value={previewAmount}
                onChange={(event) => setPreviewAmount(event.target.value)}
              />
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">{t("providerCost")}</span>
                <span className="font-semibold tabular-nums">
                  {formatCurrency(fee.fee, orderCurrency, locale)}
                </span>
              </div>
              {fee.fixedSkipped && <p className="text-xs text-destructive">{t("fixedSkipped")}</p>}
            </div>
          </Section>
        );

      case "credentials":
        return (
          <Section
            title={t("credentialsTitle")}
            hint={isEdit ? t("keepExisting") : t("credentialsHint")}
          >
            {(caps?.credentialFields ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("noValue")}</p>
            ) : (
              <div className="space-y-3">
                {(caps?.credentialFields ?? []).map((field) =>
                  renderDynamicField(
                    field,
                    credentials,
                    setCredentials,
                    gateway?.credentialsPreview?.[field.key],
                  ),
                )}
              </div>
            )}
          </Section>
        );

      case "public":
        return (
          <Section title={t("publicTitle")} hint={t("publicHint")}>
            {(caps?.publicConfigFields ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("noValue")}</p>
            ) : (
              <div className="space-y-3">
                {(caps?.publicConfigFields ?? []).map((field) =>
                  renderDynamicField(
                    { ...field, secret: false, required: false },
                    publicConfig,
                    setPublicConfig,
                  ),
                )}
              </div>
            )}
          </Section>
        );

      case "webhook":
        return (
          <div className="space-y-4">
            <Section title={t("webhookTitle")} hint={t("webhookHint")}>
              <Switch
                label={t("webhookEnabled")}
                description={t("webhookEnabledHint")}
                checked={webhookEnabled}
                onCheckedChange={setWebhookEnabled}
              />
              <div className="border-t pt-3">
                <p className="mb-1 text-sm font-medium">{t("events")}</p>
                <p className="mb-2 text-xs text-muted-foreground">{t("eventsHint")}</p>
                {(ADAPTER_EVENTS[adapter] ?? []).length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {(ADAPTER_EVENTS[adapter] ?? []).map((event) => (
                      <button
                        key={event}
                        type="button"
                        onClick={() =>
                          setWebhookEvents((prev) =>
                            prev.includes(event)
                              ? prev.filter((item) => item !== event)
                              : [...prev, event],
                          )
                        }
                        className={cn(
                          "rounded-full border px-2.5 py-1 font-mono text-[10px] transition-colors",
                          webhookEvents.includes(event)
                            ? "border-primary bg-primary/10 text-primary"
                            : "text-muted-foreground",
                        )}
                      >
                        {event}
                      </button>
                    ))}
                  </div>
                )}
                <ChipInput
                  values={webhookEvents}
                  onChange={setWebhookEvents}
                  placeholder={t("eventPlaceholder")}
                  addLabel={t("addEvent")}
                  uppercase={false}
                />
              </div>
            </Section>
            <GatewayEndpoints
              gatewayKey={key || gateway?.key || ""}
              adapter={adapter}
              events={webhookEvents}
              enabled={webhookEnabled}
              suggestedEvents={caps?.webhookEvents}
            />
          </div>
        );

      case "review":
        return (
          <Section title={t("reviewTitle")} hint={isEdit ? t("reviewUpdate") : t("reviewCreate")}>
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              {[
                [t("name"), name],
                [t("key"), key],
                [t("adapter"), selectedAdapter?.name ?? adapter],
                [t("mode"), mode === "LIVE" ? t("live") : t("sandbox")],
                [t("currencies"), currencies.join(", ") || t("noValue")],
                [t("feeType"), feeType],
                [t("events"), String(webhookEvents.length)],
                [t("enabled"), isEnabled ? tCommon("enabled") : tCommon("disabled")],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="flex items-center justify-between gap-2 rounded-md border bg-background px-3 py-2"
                >
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="truncate text-xs font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            {Object.keys(credentials).filter((field) => credentials[field]?.trim()).length > 0 && (
              <Badge variant="success">{t("credentialsTitle")}</Badge>
            )}
          </Section>
        );

      default:
        return null;
    }
  };

  return (
    <div className="space-y-5">
      {/* Stepper */}
      <ol className="no-scrollbar flex gap-1 overflow-x-auto pb-1">
        {steps.map((item, index) => {
          const Icon = item.icon;
          const done = index < step;
          const active = index === step;
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => setStep(index)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                  active
                    ? "border-primary bg-primary/10 text-primary"
                    : done
                      ? "text-foreground"
                      : "text-muted-foreground",
                )}
              >
                {done ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {item.label}
              </button>
            </li>
          );
        })}
      </ol>

      {error && (
        <div
          role="alert"
          className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </div>
      )}

      {renderStep()}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
        <Button
          variant="outline"
          onClick={step === 0 ? onCancel : () => setStep((value) => value - 1)}
          disabled={saving}
        >
          <ArrowLeft className="me-1.5 h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
          {step === 0 ? t("cancel") : t("back")}
        </Button>

        {step < steps.length - 1 ? (
          <Button onClick={() => setStep((value) => value + 1)}>
            {t("next")}
            <ArrowRight className="ms-1.5 h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
          </Button>
        ) : (
          <Button onClick={() => void save()} loading={saving}>
            <Save className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
            {isEdit ? t("update") : t("create")}
          </Button>
        )}
      </div>
    </div>
  );
}
