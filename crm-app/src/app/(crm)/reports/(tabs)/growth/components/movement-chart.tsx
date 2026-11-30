"use client";

import { Bar, BarChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from "recharts";

import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { formatCount } from "@/lib/format";

export type MovementPoint = {
  label: string;
  tooltipLabel: string;
  newSubscribers: number;
  returningSubscribers: number;
  churned: number;
  net: number;
};

const chartConfig = {
  newSubscribers: { label: "New", color: "var(--primary)" },
  returningSubscribers: { label: "Came back", color: "color-mix(in oklab, var(--primary) 45%, transparent)" },
  churned: { label: "Left", color: "var(--destructive)" },
} satisfies ChartConfig;

type MovementSeries = keyof typeof chartConfig;

function formatNet(net: number): string {
  return net > 0 ? `+${formatCount(net)}` : formatCount(net);
}

/** Subscribers gained above the zero line and lost below it, month by month. */
export function MovementChart({ points }: { points: MovementPoint[] }) {
  return (
    <ChartContainer config={chartConfig} className="aspect-auto h-72 w-full">
      <BarChart accessibilityLayer data={points} stackOffset="sign" margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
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
          width={40}
          tickLine={false}
          axisLine={false}
          tickMargin={4}
          allowDecimals={false}
          tickFormatter={(value: number) => formatCount(Math.abs(value))}
          fontSize={11}
        />
        <ReferenceLine y={0} stroke="var(--border)" />
        <ChartTooltip
          cursor={{ fill: "var(--muted)" }}
          content={
            <ChartTooltipContent
              labelFormatter={(label, payload) => {
                const point = payload?.[0]?.payload as MovementPoint | undefined;
                return point ? `${point.tooltipLabel} · net ${formatNet(point.net)}` : String(label);
              }}
              formatter={(value, name) => {
                const series = String(name) as MovementSeries;
                return (
                  <div className="flex w-full items-center justify-between gap-4">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <span
                        aria-hidden
                        className="size-2.5 shrink-0 rounded-[2px]"
                        style={{ background: `var(--color-${series})` }}
                      />
                      {chartConfig[series]?.label ?? series}
                    </span>
                    <span className="font-mono font-medium text-foreground tabular-nums">
                      {formatCount(Math.abs(Number(value)))}
                    </span>
                  </div>
                );
              }}
            />
          }
        />
        <ChartLegend content={<ChartLegendContent />} />
        <Bar dataKey="newSubscribers" stackId="movement" fill="var(--color-newSubscribers)" maxBarSize={32} />
        <Bar dataKey="returningSubscribers" stackId="movement" fill="var(--color-returningSubscribers)" maxBarSize={32} />
        <Bar dataKey="churned" stackId="movement" fill="var(--color-churned)" maxBarSize={32} />
      </BarChart>
    </ChartContainer>
  );
}
