"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@/components/ui";
import { useToast } from "@/hooks/use-toast";
import { ApiClientError, api } from "@/lib/api-client";
import { toMinorUnits } from "@/config/pricing";
import type { DraftSummary } from "@/hooks/use-editor";

interface CategoryOption {
  id: string;
  name: string;
}

interface CurrencyOption {
  code: string;
  name: string;
  symbol: string;
  decimals: number;
  isDefault: boolean;
}

export interface PublishResult {
  targetType: "ARTICLE" | "BOOK";
  content: { id: string; slug: string };
}

export interface PublishFormProps {
  draft: DraftSummary;
  /**
   * Flush pending editor changes before publishing.
   * Without this, the last keystrokes may still be inside the autosave debounce
   * window and the published content would lag behind the canvas.
   */
  prepare?: () => Promise<void>;
  onPublished?(result: PublishResult): void;
}

export function PublishForm({ draft, prepare, onPublished }: PublishFormProps) {
  const t = useTranslations("editor");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const toast = useToast();

  const [access, setAccess] = useState<"FREE" | "PAID" | "SUBSCRIBERS">("FREE");
  const [price, setPrice] = useState("0");
  const [currencyCode, setCurrencyCode] = useState("");
  const [excerpt, setExcerpt] = useState(draft?.excerpt ?? "");
  const [coverImageUrl, setCoverImageUrl] = useState(draft?.coverImageUrl ?? "");
  const [categoryId, setCategoryId] = useState(draft?.categoryId ?? "none");
  // Guard the array: this initializer runs on mount and previously threw
  // "Cannot read properties of undefined (reading 'map')" when tags was missing.
  const [tags, setTags] = useState((draft?.tags ?? []).map((tag) => tag.name).join(", "));
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Accept both response shapes: a bare array or an object wrapper.
  const categories = useQuery({
    queryKey: ["categories", "active"],
    queryFn: async () => {
      const data = await api.get<{ categories?: CategoryOption[] } | CategoryOption[]>(
        "/categories",
      );
      return Array.isArray(data) ? data : (data.categories ?? []);
    },
    staleTime: 5 * 60_000,
  });

  const currencies = useQuery({
    queryKey: ["currencies", "active"],
    queryFn: async () => {
      const data = await api.get<{ currencies?: CurrencyOption[] } | CurrencyOption[]>(
        "/currencies",
      );
      return Array.isArray(data) ? data : (data.currencies ?? []);
    },
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    if (currencyCode || !currencies.data?.length) return;
    const fallback = currencies.data.find((currency) => currency.isDefault) ?? currencies.data[0];
    if (fallback) setCurrencyCode(fallback.code);
  }, [currencies.data, currencyCode]);

  const selectedCurrency = useMemo(
    () => currencies.data?.find((currency) => currency.code === currencyCode),
    [currencies.data, currencyCode],
  );

  const publish = async () => {
    if (!draft?.id) {
      setError(tRoot("errors.generic"));
      return;
    }

    setPublishing(true);
    setError(null);
    try {
      const amount = Number(price);
      if (access === "PAID" && (!Number.isFinite(amount) || amount <= 0)) {
        setError(t("price"));
        return;
      }

      // Persist the newest document before creating the publication.
      await prepare?.();

      const result = await api.post<PublishResult>(`/editor/drafts/${draft.id}/publish`, {
        access,
        priceCents: access === "PAID" ? toMinorUnits(amount, selectedCurrency?.decimals ?? 2) : 0,
        currencyCode: currencyCode || undefined,
        categoryId: categoryId === "none" ? null : categoryId,
        excerpt: excerpt.trim() || null,
        coverImageUrl: coverImageUrl.trim() || null,
        tags: tags
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean)
          .slice(0, 10),
      });

      toast.success(t("published"));
      onPublished?.(result);
    } catch (caught) {
      const message = caught instanceof ApiClientError ? caught.message : tRoot("errors.generic");
      setError(message);
      toast.error(tRoot("errors.generic"), message);
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="space-y-4">
      {error && (
        <div
          role="alert"
          className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </div>
      )}

      <Select value={access} onValueChange={(value) => setAccess(value as typeof access)}>
        <SelectTrigger label={t("access")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="FREE">{tCommon("free")}</SelectItem>
          <SelectItem value="PAID">{tCommon("paid")}</SelectItem>
          <SelectItem value="SUBSCRIBERS">{tCommon("subscribersOnly")}</SelectItem>
        </SelectContent>
      </Select>

      {access === "PAID" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label={t("price")}
            type="number"
            min="0"
            step={selectedCurrency?.decimals === 0 ? "1" : "0.01"}
            value={price}
            onChange={(event) => setPrice(event.target.value)}
          />
          <Select value={currencyCode} onValueChange={setCurrencyCode}>
            <SelectTrigger label={t("currency")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(currencies.data ?? []).map((currency) => (
                <SelectItem key={currency.code} value={currency.code}>
                  {currency.code} — {currency.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <Textarea
        label={t("excerpt")}
        rows={3}
        value={excerpt}
        onChange={(event) => setExcerpt(event.target.value)}
      />
      <Input
        label={t("coverImage")}
        value={coverImageUrl}
        onChange={(event) => setCoverImageUrl(event.target.value)}
        placeholder="https://"
      />

      <Select value={categoryId} onValueChange={setCategoryId}>
        <SelectTrigger label={t("category")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {/* This option clears the category; it is not the "free" access label. */}
          <SelectItem value="none">{tCommon("none")}</SelectItem>
          {(categories.data ?? []).map((category) => (
            <SelectItem key={category.id} value={category.id}>
              {category.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Input
        label={t("tags")}
        hint={t("tagsHint")}
        value={tags}
        onChange={(event) => setTags(event.target.value)}
      />

      <Button className="w-full" onClick={() => void publish()} loading={publishing}>
        {publishing ? t("publishing") : tCommon("publish")}
      </Button>
    </div>
  );
}
