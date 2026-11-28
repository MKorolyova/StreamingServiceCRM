import { TrendingUp } from "lucide-react";

import { StatTile } from "@/app/components/stat-tile";
import { ChartCard } from "@/components/chart-card";
import { EmptyState } from "@/components/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LIST_PRICE_CURRENCY } from "@/constants/constants";
import { formatCount, formatMoney, formatPercent } from "@/lib/format";

import {
  churnRateOf,
  formatMonthLong,
  formatMonthShort,
  formatMovementMonth,
  listMonthlyMovement,
  summarizeGrowth,
} from "../../../queries";
import type { ReportPeriod } from "../../../validators";
import { MovementChart } from "./movement-chart";
import { TrendChart } from "../../../components/trend-chart";

function formatSignedCount(value: number): string {
  return value > 0 ? `+${formatCount(value)}` : formatCount(value);
}

function formatSignedPercent(ratio: number | null): string {
  if (ratio === null) return "—";
  return ratio > 0 ? `+${formatPercent(ratio)}` : formatPercent(ratio);
}

function formatSignedMoney(cents: number): string {
  const amount = formatMoney(Math.abs(cents), LIST_PRICE_CURRENCY);
  if (cents === 0) return amount;
  return cents > 0 ? `+${amount}` : `−${amount}`;
}

export async function GrowthTab({ period }: { period: ReportPeriod }) {
  const months = await listMonthlyMovement(period);
  const summary = summarizeGrowth(months);

  if (!summary) {
    return (
      <EmptyState
        icon={TrendingUp}
        title="No subscriptions yet"
        description="Growth is worked out from subscription history. It appears here once subscribers have started a plan."
      />
    );
  }

  const since = formatMonthLong(summary.firstMonth.month);

  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Growth summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          title="Subscribed now"
          value={formatCount(summary.activeNow)}
          note={`${formatSignedCount(summary.netChange)} since the start of ${since}`}
        />
        <StatTile
          title="Net growth"
          value={formatSignedPercent(summary.growthRate)}
          note={
            summary.growthRate === null
              ? `No one was subscribed at the start of ${since}`
              : `From ${formatCount(summary.activeAtStart)} to ${formatCount(summary.activeNow)} subscribers`
          }
        />
        <StatTile
          title="Subscribers gained"
          value={formatCount(summary.newSubscribers + summary.returningSubscribers)}
          note={`${formatCount(summary.newSubscribers)} new, ${formatCount(summary.returningSubscribers)} came back, ${formatCount(summary.churned)} left`}
        />
        <StatTile
          title="Monthly recurring revenue"
          value={formatMoney(summary.mrrNowCents, LIST_PRICE_CURRENCY)}
          note={`${formatSignedMoney(summary.mrrNowCents - summary.mrrAtStartCents)} since the start of ${since}, at list price`}
        />
      </section>

      <section aria-label="Growth over time" className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Subscribers over time" description="Subscribed at the end of each month.">
          <TrendChart
            format="count"
            seriesLabel="Subscribers"
            points={months.map((month) => ({
              label: formatMonthShort(month.month),
              tooltipLabel: formatMovementMonth(month),
              value: month.activeAtEnd,
              note: `${formatSignedCount(month.activeAtEnd - month.activeAtStart)} over the month`,
            }))}
          />
        </ChartCard>

        <ChartCard
          title="Monthly recurring revenue"
          description="List price of every plan open at the end of each month."
        >
          <TrendChart
            format="money"
            seriesLabel="Recurring revenue"
            points={months.map((month) => ({
              label: formatMonthShort(month.month),
              tooltipLabel: formatMovementMonth(month),
              value: month.mrrCents,
              note: `${formatSignedMoney(month.mrrCents - month.mrrAtStartCents)} over the month`,
            }))}
          />
        </ChartCard>
      </section>

      <ChartCard
        title="Gained and lost each month"
        description="New and returning subscribers above the line, those who left below it. Plan changes are not counted."
      >
        <MovementChart
          points={months.map((month) => ({
            label: formatMonthShort(month.month),
            tooltipLabel: formatMovementMonth(month),
            newSubscribers: month.newSubscribers,
            returningSubscribers: month.returningSubscribers,
            churned: -month.churned,
            net: month.activeAtEnd - month.activeAtStart,
          }))}
        />
      </ChartCard>

      <ChartCard title="Month by month" description="The numbers behind the charts, most recent month first.">
        <Table className="text-sm">
          <TableHeader>
            <TableRow>
              <TableHead>Month</TableHead>
              <TableHead className="text-right">Start</TableHead>
              <TableHead className="text-right">New</TableHead>
              <TableHead className="text-right">Came back</TableHead>
              <TableHead className="text-right">Left</TableHead>
              <TableHead className="text-right">End</TableHead>
              <TableHead className="text-right">Net</TableHead>
              <TableHead className="text-right">Churn rate</TableHead>
              <TableHead className="text-right">Recurring revenue</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {months.toReversed().map((month) => {
              const net = month.activeAtEnd - month.activeAtStart;
              return (
                <TableRow key={month.month}>
                  <TableCell className="whitespace-nowrap">{formatMovementMonth(month)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCount(month.activeAtStart)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCount(month.newSubscribers)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCount(month.returningSubscribers)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCount(month.churned)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCount(month.activeAtEnd)}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{formatSignedCount(net)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatPercent(churnRateOf(month))}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatMoney(month.mrrCents, LIST_PRICE_CURRENCY)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </ChartCard>
    </div>
  );
}
