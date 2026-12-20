"use client";

import { useLocale, useTranslations } from "next-intl";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatCurrency } from "@/lib/format";

export interface RevenuePoint {
  date: string;
  revenue: number;
  orders: number;
}

export interface RevenueChartProps {
  data: RevenuePoint[];
  currencyCode?: string;
  className?: string;
}

export function RevenueChart({ data, currencyCode = "USD", className }: RevenueChartProps) {
  const t = useTranslations("admin");
  const locale = useLocale();

  if (data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
        {t("last7Days.noData")}
      </div>
    );
  }

  const formatted = data.map((point) => ({
    ...point,
    label: new Date(point.date).toLocaleDateString(locale, {
      month: "short",
      day: "numeric",
    }),
  }));

  return (
    <div className={className}>
      <ResponsiveContainer width="100%" height={280}>
        <AreaChart data={formatted} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="hsl(var(--teal))" stopOpacity={0.4} />
              <stop offset="100%" stopColor="hsl(var(--teal))" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis
            dataKey="label"
            stroke="hsl(var(--muted-foreground))"
            fontSize={11}
            tickLine={false}
          />
          <YAxis
            stroke="hsl(var(--muted-foreground))"
            fontSize={11}
            tickLine={false}
            tickFormatter={(value) =>
              formatCurrency(value, currencyCode, locale).replace(/\.\d{2}$/, "")
            }
          />
          <Tooltip
            contentStyle={{
              background: "hsl(var(--popover))",
              border: "1px solid hsl(var(--border))",
              borderRadius: "var(--radius)",
            }}
            formatter={(value: number) => [
              formatCurrency(value, currencyCode, locale),
              t("last7Days.grossRevenue"),
            ]}
            labelStyle={{ color: "hsl(var(--foreground))" }}
          />
          <Area
            type="monotone"
            dataKey="revenue"
            stroke="hsl(var(--teal))"
            strokeWidth={2}
            fill="url(#revenueFill)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
