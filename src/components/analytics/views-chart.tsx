"use client";

import { useLocale } from "next-intl";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatCompact } from "@/lib/format";

export interface ViewsPoint {
  date: string;
  views: number;
}

export interface ViewsChartProps {
  data: ViewsPoint[];
  className?: string;
}

export function ViewsChart({ data, className }: ViewsChartProps) {
  const locale = useLocale();

  if (data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
        No data yet
      </div>
    );
  }

  const formatted = data.map((point) => ({
    ...point,
    label: new Date(point.date).toLocaleDateString(locale, { month: "short", day: "numeric" }),
  }));

  return (
    <div className={className}>
      <ResponsiveContainer width="100%" height={280}>
        <BarChart data={formatted} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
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
            tickFormatter={(value) => formatCompact(value, locale)}
          />
          <Tooltip
            contentStyle={{
              background: "hsl(var(--popover))",
              border: "1px solid hsl(var(--border))",
              borderRadius: "var(--radius)",
            }}
            formatter={(value: number) => [formatCompact(value, locale), "Views"]}
            labelStyle={{ color: "hsl(var(--foreground))" }}
          />
          <Bar dataKey="views" fill="hsl(var(--ink))" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}