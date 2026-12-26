"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Scale, ShieldCheck } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";

type TargetType = "ARTICLE" | "BOOK" | "CHAPTER" | "POST" | "COMMENT";

interface FormState {
  claimantName: string;
  claimantEmail: string;
  claimantPhone: string;
  originalWorkUrl: string;
  targetType: TargetType;
  targetId: string;
  description: string;
  signature: string;
  goodFaith: boolean;
  accurate: boolean;
}

const INITIAL: FormState = {
  claimantName: "",
  claimantEmail: "",
  claimantPhone: "",
  originalWorkUrl: "",
  targetType: "ARTICLE",
  targetId: "",
  description: "",
  signature: "",
  goodFaith: false,
  accurate: false,
};

/**
 * CHANGE (seo): moved out of page.tsx unchanged so the route can be a server
 * component that exports generateMetadata. Only the export name changed
 * (DmcaPage → DmcaClient); every validation rule, API call and piece of markup
 * below is exactly as it was.
 */
export function DmcaClient() {
  const t = useTranslations("dmca");
  const tCommon = useTranslations("common");

  const [form, setForm] = useState<FormState>(INITIAL);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [caseId, setCaseId] = useState<string | null>(null);

  const submit = useMutation({
    mutationFn: () =>
      api.post<{ caseId: string }>("/dmca", {
        claimantName: form.claimantName.trim(),
        claimantEmail: form.claimantEmail.trim(),
        claimantPhone: form.claimantPhone.trim() || null,
        originalWorkUrl: form.originalWorkUrl.trim(),
        targetType: form.targetType,
        targetId: form.targetId.trim(),
        description: form.description.trim(),
        signature: form.signature.trim(),
        goodFaith: true,
        accurate: true,
      }),
    onSuccess: (result) => {
      setCaseId(result.caseId);
      setForm(INITIAL);
      setErrors({});
    },
    onError: (error) => {
      if (error instanceof ApiClientError && error.details && typeof error.details === "object") {
        const fieldErrors = error.details as Record<string, string[]>;
        const mapped: Partial<Record<keyof FormState, string>> = {};
        for (const [key, value] of Object.entries(fieldErrors)) {
          if (Array.isArray(value) && value[0]) mapped[key as keyof FormState] = value[0];
        }
        setErrors(mapped);
      }
    },
  });

  const validate = (): boolean => {
    const next: Partial<Record<keyof FormState, string>> = {};
    if (form.claimantName.trim().length < 2) next.claimantName = t("required");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.claimantEmail.trim()))
      next.claimantEmail = t("invalidEmail");
    if (!/^https?:\/\/.+/.test(form.originalWorkUrl.trim())) next.originalWorkUrl = t("invalidUrl");
    if (!form.targetId.trim()) next.targetId = t("required");
    if (form.description.trim().length < 20) next.description = t("descriptionMin");
    if (form.signature.trim().length < 2) next.signature = t("required");
    if (!form.goodFaith) next.goodFaith = t("mustAgree");
    if (!form.accurate) next.accurate = t("mustAgree");
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  if (caseId) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 sm:px-6">
        <Card className="ink-card grain">
          <CardContent className="flex flex-col items-center gap-4 p-10 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[hsl(var(--teal)/0.16)]">
              <ShieldCheck className="teal-text h-7 w-7" aria-hidden="true" />
            </span>
            <h1 className="text-2xl font-bold tracking-tight">{t("receivedTitle")}</h1>
            <p className="max-w-md text-sm leading-7 text-muted-foreground">{t("receivedDesc")}</p>
            <p className="rounded-md bg-muted px-3 py-1.5 font-mono text-xs">{caseId}</p>
            <Button variant="outline" onClick={() => setCaseId(null)}>
              {t("submitAnother")}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-8 px-4 py-14 sm:px-6">
      <header className="space-y-4">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[hsl(var(--vermillion)/0.12)]">
            <Scale className="vermillion-text h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t("title")}</h1>
            <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
          </div>
        </div>
        <div className="rule-line h-px w-full" aria-hidden="true" />
        <p className="text-pretty text-sm leading-7 text-muted-foreground">{t("intro")}</p>
      </header>

      <Card>
        <CardContent className="space-y-5 p-6 sm:p-8">
          {submit.isError && (
            <div
              role="alert"
              className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {submit.error instanceof ApiClientError ? submit.error.message : t("submitFailed")}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label={t("claimantName")}
              value={form.claimantName}
              error={errors.claimantName}
              onChange={(event) => setForm({ ...form, claimantName: event.target.value })}
              autoComplete="name"
            />
            <Input
              label={t("claimantEmail")}
              type="email"
              value={form.claimantEmail}
              error={errors.claimantEmail}
              onChange={(event) => setForm({ ...form, claimantEmail: event.target.value })}
              autoComplete="email"
            />
          </div>

          <Input
            label={t("claimantPhone")}
            value={form.claimantPhone}
            onChange={(event) => setForm({ ...form, claimantPhone: event.target.value })}
            autoComplete="tel"
          />

          <Input
            label={t("originalWorkUrl")}
            hint={t("originalWorkUrlHint")}
            value={form.originalWorkUrl}
            error={errors.originalWorkUrl}
            onChange={(event) => setForm({ ...form, originalWorkUrl: event.target.value })}
            placeholder="https://"
          />

          <div className="grid gap-4 sm:grid-cols-[180px_minmax(0,1fr)]">
            <Select
              value={form.targetType}
              onValueChange={(value) => setForm({ ...form, targetType: value as TargetType })}
            >
              <SelectTrigger label={t("targetType")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["ARTICLE", "BOOK", "CHAPTER", "POST", "COMMENT"] as TargetType[]).map((type) => (
                  <SelectItem key={type} value={type}>
                    {type}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Input
              label={t("targetId")}
              hint={t("targetIdHint")}
              value={form.targetId}
              error={errors.targetId}
              onChange={(event) => setForm({ ...form, targetId: event.target.value })}
            />
          </div>

          <Textarea
            label={t("description")}
            hint={t("descriptionHint")}
            rows={5}
            value={form.description}
            error={errors.description}
            onChange={(event) => setForm({ ...form, description: event.target.value })}
          />

          <Input
            label={t("signature")}
            hint={t("signatureHint")}
            value={form.signature}
            error={errors.signature}
            onChange={(event) => setForm({ ...form, signature: event.target.value })}
          />

          <div className="space-y-3 rounded-lg border bg-muted/40 p-4">
            <Checkbox
              label={t("goodFaith")}
              checked={form.goodFaith}
              onCheckedChange={(checked) => setForm({ ...form, goodFaith: checked })}
            />
            {errors.goodFaith && <p className="text-xs text-destructive">{errors.goodFaith}</p>}
            <Checkbox
              label={t("accurate")}
              checked={form.accurate}
              onCheckedChange={(checked) => setForm({ ...form, accurate: checked })}
            />
            {errors.accurate && <p className="text-xs text-destructive">{errors.accurate}</p>}
          </div>

          <Button
            className="w-full"
            size="lg"
            onClick={() => {
              if (validate()) submit.mutate();
            }}
            loading={submit.isPending}
          >
            {tCommon("confirm")} — {t("submit")}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
