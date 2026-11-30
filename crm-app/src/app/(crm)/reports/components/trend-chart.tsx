"use client";

import { useId } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { LIST_PRICE_CURRENCY } from "@/constants/constants";
import { formatCount, formatMoney, formatPercent } from "@/lib/format";

export type TrendFormat = "count" | "percent" | "money";

export type TrendPoint = {
  label: string;
  tooltipLabel: string;
  value: number | null;
  note?: string;
};

type TrendChartProps = {
  points: TrendPoint[];
  format: TrendFormat;
  seriesLabel: string;
};

const compactCount = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const compactMoney = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: LIST_PRICE_CURRENCY,
  notation: "compact",
  maximumFractionDigits: 1,
});

function formatValue(value: number, format: TrendFormat): string {
  if (format === "percent") return formatPercent(value);
  if (format === "money") return formatMoney(value, LIST_PRICE_CURRENCY);
  return formatCount(value);
}

function formatTick(value: number, format: TrendFormat): string {
  if (format === "percent") return `${Math.round(value * 100)}%`;
  if (format === "money") return compactMoney.format(value / 100);
  return compactCount.format(value);
}

/** One measure over time, drawn as a thin line over a soft area that starts at zero. */
export function TrendChart({ points, format, seriesLabel }: TrendChartProps) {
  const gradientId = `trend-fill-${useId().replace(/:/g, "")}`;
  const chartConfig = { value: { label: seriesLabel, color: "var(--primary)" } } satisfies ChartConfig;

  return (
    <ChartContainer config={chartConfig} className="aspect-auto h-64 w-full">
      <AreaChart accessibilityLayer data={points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-value)" stopOpacity={0.22} />
            <stop offset="100%" stopColor="var(--color-value)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={24}
          className="font-mono uppercase"
          fontSize={11}
        />
        <YAxis
          width={52}
          tickLine={false}
          axisLine={false}
          tickMargin={4}
          domain={[0, "auto"]}
          allowDecimals={format !== "count"}
          tickFormatter={(value: number) => formatTick(value, format)}
          fontSize={11}
        />
        <ChartTooltip
          cursor={{ strokeDasharray: "3 3" }}
          content={
            <ChartTooltipContent
              indicator="line"
              labelFormatter={(label, payload) => {
                const point = payload?.[0]?.payload as TrendPoint | undefined;
                return point?.tooltipLabel ?? String(label);
              }}
              formatter={(value, _name, item) => {
                const point = item.payload as TrendPoint;
                return (
                  <div className="flex flex-col gap-0.5">
                    <span className="font-mono font-medium text-foreground tabular-nums">
                      {value === null || value === undefined ? "No data" : formatValue(Number(value), format)}
                    </span>
                    {point.note && <span className="text-muted-foreground">{point.note}</span>}
                  </div>
                );
              }}
            />
          }
        />
        <Area
          dataKey="value"
          type="monotone"
          stroke="var(--color-value)"
          strokeWidth={2}
          fill={`url(#${gradientId})`}
          dot={false}
          activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--background)" }}
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartContainer>
  );
}
