"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { BookOpen, FileText } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
// import {
//   Badge,
//   Button,
//   Dialog,
//   DialogContent,
//   DialogDescription,
//   DialogFooter,
//   DialogHeader,
//   DialogTitle,
//   Input,
//   Select,
//   SelectContent,
//   SelectItem,
//   SelectTrigger,
//   SelectValue,
//   Spinner,
// } from "@/components/ui";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/format";
import { toMinorUnits } from "@/config/pricing";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { Spinner } from "../ui/spinner";
import { Badge } from "../ui/badge";
import { Input } from "../ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { Button } from "../ui/button";

interface ContentRow {
  id: string;
  title: string;
  slug: string;
  priceCents: number;
  currencyCode: string;
  access: string;
  status: string;
}

interface CurrencyOption {
  code: string;
  name: string;
  decimals: number;
  isDefault: boolean;
}

export interface ListForSaleDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
}

export function ListForSaleDialog({ open, onOpenChange }: ListForSaleDialogProps) {
  const t = useTranslations("marketplace");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [selected, setSelected] = useState<{ type: "ARTICLE" | "BOOK"; row: ContentRow } | null>(
    null,
  );
  const [price, setPrice] = useState("");
  const [currencyCode, setCurrencyCode] = useState("");

  const articles = useQuery({
    queryKey: ["marketplace", "candidates", "articles"],
    queryFn: () =>
      api.getPage<ContentRow>("/articles", {
        query: { mine: true, access: "PAID", status: "PUBLISHED", pageSize: 50 },
      }),
    enabled: open,
  });

  const books = useQuery({
    queryKey: ["marketplace", "candidates", "books"],
    queryFn: () =>
      api.getPage<ContentRow>("/books", {
        query: { mine: true, access: "PAID", status: "PUBLISHED", pageSize: 50 },
      }),
    enabled: open,
  });

  const currencies = useQuery({
    queryKey: ["currencies", "active"],
    queryFn: () =>
      api.get<{ currencies: CurrencyOption[] }>("/currencies").then((d) => d.currencies),
    enabled: open,
    staleTime: 300_000,
  });

  const candidates = useMemo(
    () => [
      ...(articles.data?.items ?? []).map((row) => ({ type: "ARTICLE" as const, row })),
      ...(books.data?.items ?? []).map((row) => ({ type: "BOOK" as const, row })),
    ],
    [articles.data, books.data],
  );

  const activeCurrency = currencies.data?.find((c) => c.code === currencyCode);

  const createMutation = useMutation({
    mutationFn: () =>
      api.post("/marketplace/items", {
        targetType: selected!.type,
        targetId: selected!.row.id,
        priceCents: toMinorUnits(Number(price), activeCurrency?.decimals ?? 2),
        currencyCode,
      }),
    onSuccess: () => {
      toast.success(t("listingCreated"));
      void queryClient.invalidateQueries({ queryKey: ["marketplace"] });
      setSelected(null);
      setPrice("");
      onOpenChange(false);
    },
    onError: (error) =>
      toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined),
  });

  const pick = (type: "ARTICLE" | "BOOK", row: ContentRow) => {
    setSelected({ type, row });
    setCurrencyCode(row.currencyCode);
    setPrice((row.priceCents / 100).toFixed(2));
  };

  const loading = articles.isLoading || books.isLoading;
  const valid = selected && Number(price) > 0 && currencyCode.length === 3;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("listForSale")}</DialogTitle>
          <DialogDescription>{t("listForSaleDesc")}</DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex justify-center py-10">
            <Spinner size="lg" />
          </div>
        ) : candidates.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{t("noPaidContent")}</p>
        ) : (
          <div className="space-y-4">
            <ul className="max-h-64 space-y-2 overflow-y-auto pe-1">
              {candidates.map(({ type, row }) => {
                const active = selected?.row.id === row.id;
                const Icon = type === "BOOK" ? BookOpen : FileText;
                return (
                  <li key={row.id}>
                    <button
                      type="button"
                      onClick={() => pick(type, row)}
                      className={`flex w-full items-center gap-3 rounded-lg border p-3 text-start transition-colors ${
                        active ? "border-primary bg-primary/10" : "hover:bg-accent"
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">
                        {row.title}
                      </span>
                      <Badge variant="outline" className="shrink-0 text-[10px]">
                        {formatCurrency(row.priceCents, row.currencyCode, locale)}
                      </Badge>
                    </button>
                  </li>
                );
              })}
            </ul>

            {selected && (
              <div className="grid gap-3 border-t pt-4 sm:grid-cols-2">
                <Input
                  label={t("price")}
                  type="number"
                  min="0"
                  step={activeCurrency?.decimals === 0 ? "1" : "0.01"}
                  value={price}
                  onChange={(event) => setPrice(event.target.value)}
                />
                <Select value={currencyCode} onValueChange={setCurrencyCode}>
                  <SelectTrigger label={tCommon("currency")}>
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
          </div>
        )}

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={createMutation.isPending}
          >
            {tCommon("cancel")}
          </Button>
          <Button
            onClick={() => createMutation.mutate()}
            loading={createMutation.isPending}
            disabled={!valid}
          >
            {t("listForSale")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
