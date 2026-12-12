"use client";

import { useLocale, useTranslations } from "next-intl";
import {
  Badge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { formatCurrency, formatRelativeTime } from "@/lib/format";

export interface LedgerEntry {
  id: string;
  type: string;
  amountCents: number;
  balanceAfterCents: number;
  referenceType: string | null;
  referenceId: string | null;
  description: string | null;
  createdAt: string;
}

export interface LedgerTableProps {
  entries: LedgerEntry[];
  currencyCode: string;
}

export function LedgerTable({ entries, currencyCode }: LedgerTableProps) {
  const t = useTranslations("wallet");
  const locale = useLocale();

  if (entries.length === 0) {
    return (
      <div className="py-12 text-center text-sm text-muted-foreground">
        {t("noEntries") ?? "No ledger entries yet."}
      </div>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t("date")}</TableHead>
          <TableHead>{t("type")}</TableHead>
          <TableHead>{t("reference")}</TableHead>
          <TableHead className="text-end">{t("amount")}</TableHead>
          <TableHead className="text-end">{t("balance")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {entries.map((entry) => (
          <TableRow key={entry.id}>
            <TableCell className="text-sm text-muted-foreground">
              {formatRelativeTime(entry.createdAt, locale)}
            </TableCell>
            <TableCell>
              <Badge variant={entry.amountCents >= 0 ? "success" : "destructive"}>
                {entry.type}
              </Badge>
            </TableCell>
            <TableCell className="text-sm text-muted-foreground">
              {entry.referenceType
                ? `${entry.referenceType}${entry.referenceId ? ` #${entry.referenceId.slice(0, 8)}` : ""}`
                : "—"}
              {entry.description && <p className="mt-0.5 text-xs">{entry.description}</p>}
            </TableCell>
            <TableCell
              className={`text-end tabular-nums ${
                entry.amountCents >= 0 ? "teal-text" : "vermillion-text"
              }`}
            >
              {entry.amountCents >= 0 ? "+" : ""}
              {formatCurrency(Math.abs(entry.amountCents), currencyCode, locale)}
            </TableCell>
            <TableCell className="text-end tabular-nums">
              {formatCurrency(entry.balanceAfterCents, currencyCode, locale)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
