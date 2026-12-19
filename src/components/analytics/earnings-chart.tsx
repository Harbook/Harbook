"use client";

import { useMemo } from "react";
import { useLocale } from "next-intl";
import { formatCurrency } from "@/lib/format";
import type { EarningsTimeSeriesPoint } from "@/server/analytics/earnings-analytics.service";

export interface EarningsChartProps {
  data: EarningsTimeSeriesPoint[];
  currencyCode: string;
}

export function EarningsChart({ data, currencyCode }: EarningsChartProps) {
  const locale = useLocale();
  const maxNet = useMemo(() => Math.max(...data.map((d) => d.netCents), 1), [data]);

  if (data.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-sm text-muted-foreground">
        No data
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-end gap-1" style={{ height: "200px" }}>
        {data.map((point) => {
          const height = Math.max(2, (point.netCents / maxNet) * 100);
          return (
            <div
              key={point.date}
              className="group relative flex-1 cursor-pointer"
              style={{ height: `${height}%` }}
            >
              <div
                className="h-full w-full rounded-t bg-gradient-to-t from-[hsl(var(--teal))] to-[hsl(var(--teal)/0.6)] transition-all hover:from-[hsl(var(--teal)/0.8)] hover:to-[hsl(var(--teal)/0.4)]"
                title={`${point.date}: ${formatCurrency(point.netCents, currencyCode, locale)} (${point.orders} orders)`}
              />
              <div className="pointer-events-none absolute bottom-full left-1/2 mb-2 hidden -translate-x-1/2 rounded bg-popover px-2 py-1 text-xs shadow group-hover:block">
                <p className="font-semibold">
                  {formatCurrency(point.netCents, currencyCode, locale)}
                </p>
                <p className="text-muted-foreground">{point.orders} orders</p>
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>{data[0]?.date}</span>
        <span>{data[data.length - 1]?.date}</span>
      </div>
    </div>
  );
}
