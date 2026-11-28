import { UserMinus } from "lucide-react";

import { StatTile } from "@/app/components/stat-tile";
import { BarChart } from "@/components/bar-chart";
import { BarList } from "@/components/bar-list";
import { ChartCard } from "@/components/chart-card";
import { EmptyState } from "@/components/empty-state";
import { formatCount, formatDuration, formatPercent } from "@/lib/format";

import {
  churnRateOf,
  formatMonthLong,
  formatMonthShort,
  formatMovementMonth,
  getChurnTotals,
  listChurnByPlan,
  listChurnReasons,
  listMonthlyMovement,
  rateOf,
  summarizeChurn,
} from "../../../queries";
import type { ReportPeriod } from "../../../validators";
import { TrendChart } from "../../../components/trend-chart";

export async function ChurnTab({ period }: { period: ReportPeriod }) {
  const [months, totals, reasons, planChurn] = await Promise.all([
    listMonthlyMovement(period),
    getChurnTotals(period),
    listChurnReasons(period),
    listChurnByPlan(period),
  ]);

  if (months.length === 0) {
    return (
      <EmptyState
        icon={UserMinus}
        title="No subscriptions yet"
        description="Churn is worked out from subscription history. It appears here once subscribers have started a plan."
      />
    );
  }

  const summary = summarizeChurn(months);
  const lastFullMonth = summary.lastFullMonth;
  const lastFullMonthRate = lastFullMonth ? churnRateOf(lastFullMonth) : null;
  const measuredPlans = planChurn.filter((plan) => plan.subscribers > 0);

  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Churn summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          title="Churn last full month"
          value={formatPercent(lastFullMonthRate)}
          note={
            lastFullMonth
              ? `${formatCount(lastFullMonth.churned)} of ${formatCount(lastFullMonth.activeAtStart)} left in ${formatMonthLong(lastFullMonth.month)}`
              : "No month in this period has finished yet"
          }
        />
        <StatTile
          title="Average monthly churn"
          value={formatPercent(summary.averageMonthlyRate)}
          note={`Across ${formatCount(summary.fullMonths)} finished ${summary.fullMonths === 1 ? "month" : "months"}`}
        />
        <StatTile
          title="Subscribers lost"
          value={formatCount(summary.subscribersLost)}
          note="Ended their plan without starting another"
        />
        <StatTile
          title="Time before leaving"
          value={totals.averageTenureDays === null ? "—" : formatDuration(totals.averageTenureDays)}
          note={
            totals.cancellations === 0
              ? "No one has left in this period"
              : `Average from first day to last, over ${formatCount(totals.cancellations)} cancellations`
          }
        />
      </section>

      <section aria-label="Churn over time" className="grid gap-4 lg:grid-cols-2">
        <ChartCard
          title="Monthly churn rate"
          description="Share of subscribers who left each month, out of those subscribed when it began."
        >
          <TrendChart
            format="percent"
            seriesLabel="Churn rate"
            points={months.map((month) => ({
              label: formatMonthShort(month.month),
              tooltipLabel: formatMovementMonth(month),
              value: churnRateOf(month),
              note: `${formatCount(month.churned)} of ${formatCount(month.activeAtStart)} left`,
            }))}
          />
        </ChartCard>

        <ChartCard
          title="Subscribers lost per month"
          description="Subscribed when the month began, gone by its end. The darkest bar is the worst month."
          isEmpty={summary.subscribersLost === 0}
          emptyDescription="No one has left in this period."
        >
          <BarChart
            unit="lost"
            entries={months.map((month) => ({
              label: month.isPartial ? `${formatMonthShort(month.month)}*` : formatMonthShort(month.month),
              value: month.churned,
            }))}
          />
          {months.at(-1)?.isPartial && (
            <p className="mt-3 text-xs text-muted-foreground">* The current month only runs to today.</p>
          )}
        </ChartCard>
      </section>

      <section aria-label="Why subscribers leave" className="grid gap-4 lg:grid-cols-2">
        <ChartCard
          title="Why subscribers left"
          description="The reason recorded on the plan they cancelled. Plan changes are not counted."
          isEmpty={reasons.length === 0}
          emptyDescription="No one has left in this period."
        >
          <BarList
            entries={reasons.map((reason) => ({
              label: reason.reason,
              value: reason.cancellations,
              note: `${formatPercent(rateOf(reason.cancellations, totals.cancellations), 0)} of cancellations`,
            }))}
          />
        </ChartCard>

        <ChartCard
          title="Churn by plan"
          description="Share of subscribers on each plan during this period who left from it."
          isEmpty={measuredPlans.length === 0}
          emptyDescription="No one was on a plan in this period."
        >
          <BarList
            max={1}
            entries={measuredPlans.map((plan) => {
              const rate = rateOf(plan.cancellations, plan.subscribers) ?? 0;
              return {
                label: plan.planName,
                value: rate,
                display: formatPercent(rate),
                note: `${formatCount(plan.cancellations)} of ${formatCount(plan.subscribers)} subscribers left`,
              };
            })}
          />
        </ChartCard>
      </section>
    </div>
  );
}
