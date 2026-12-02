"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { CreditCard, Wallet as WalletIcon } from "lucide-react";
import { Badge, Button, Card, CardContent } from "@/components/ui";
import { cn } from "@/lib/utils";

export interface PaymentMethod {
  id: string;
  type: "card" | "wallet" | "bank";
  label: string;
  last4?: string;
  brand?: string;
  isDefault?: boolean;
}

export interface PaymentMethodsProps {
  methods: PaymentMethod[];
  selectedId?: string | null;
  onSelect(id: string): void;
  onAdd?(): void;
  onRemove?(id: string): void;
}

export function PaymentMethods({
  methods,
  selectedId,
  onSelect,
  onAdd,
  onRemove,
}: PaymentMethodsProps) {
  const t = useTranslations("payments");
  const tCommon = useTranslations("common");

  if (methods.length === 0) {
    return (
      <Card>
        <CardContent className="space-y-3 p-6 text-center">
          <CreditCard className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">{t("noMethods")}</p>
          {onAdd && (
            <Button variant="outline" size="sm" onClick={onAdd}>
              {t("addMethod")}
            </Button>
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-2">
      {methods.map((method) => {
        const selected = method.id === selectedId;
        const Icon = method.type === "card" ? CreditCard : WalletIcon;

        return (
          <button
            key={method.id}
            type="button"
            onClick={() => onSelect(method.id)}
            className={cn(
              "flex w-full items-center gap-3 rounded-lg border p-3 text-start transition-colors",
              selected
                ? "border-primary bg-primary/5"
                : "hover:bg-accent",
            )}
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary">
              <Icon className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{method.label}</p>
              {method.last4 && (
                <p className="text-xs text-muted-foreground">
                  •••• {method.last4}
                  {method.brand && ` · ${method.brand}`}
                </p>
              )}
            </div>
            {method.isDefault && (
              <Badge variant="secondary" className="text-[10px]">
                {t("default")}
              </Badge>
            )}
            {onRemove && (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onRemove(method.id);
                }}
                className="text-xs text-destructive hover:underline"
              >
                {tCommon("remove" as never) ?? "Remove"}
              </button>
            )}
          </button>
        );
      })}

      {onAdd && (
        <Button variant="outline" className="w-full" onClick={onAdd}>
          {t("addMethod")}
        </Button>
      )}
    </div>
  );
}