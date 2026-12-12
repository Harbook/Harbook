"use client";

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
          // A row is a container, not a button: nesting the remove button inside
          // a selectable button produced invalid interactive markup.
          <div
            key={method.id}
            className={cn(
              "flex w-full items-center gap-3 rounded-lg border p-3 transition-colors",
              selected ? "border-primary bg-primary/5" : "hover:bg-accent",
            )}
          >
            <button
              type="button"
              onClick={() => onSelect(method.id)}
              aria-pressed={selected}
              className="flex min-w-0 flex-1 items-center gap-3 text-start"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary">
                <Icon className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{method.label}</span>
                {method.last4 && (
                  <span className="block text-xs text-muted-foreground">
                    •••• {method.last4}
                    {method.brand && ` · ${method.brand}`}
                  </span>
                )}
              </span>
            </button>

            {method.isDefault && (
              <Badge variant="secondary" className="shrink-0 text-[10px]">
                {t("default")}
              </Badge>
            )}

            {onRemove && (
              <button
                type="button"
                onClick={() => onRemove(method.id)}
                className="shrink-0 text-xs text-destructive hover:underline"
              >
                {tCommon("delete")}
              </button>
            )}
          </div>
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
