import { UserCheck } from "lucide-react";

import { StatTile } from "@/app/components/stat-tile";
import { BarList } from "@/components/bar-list";
import { ChartCard } from "@/components/chart-card";
import { EmptyState } from "@/components/empty-state";
import { formatCount, formatDuration, formatPercent } from "@/lib/format";

import {
  buildCohortRows,
  buildRetentionCurve,
  listCohortRetention,
  listRetentionByFirstPlan,
  rateOf,
  RETENTION_MAX_MONTH_OFFSET,
} from "../../../queries";
import type { ReportPeriod } from "../../../validators";
import { CohortTable } from "./cohort-table";
import { TrendChart } from "../../../components/trend-chart";

const HEADLINE_OFFSETS = [1, 3, 6, 12] as const;

function describeOffset(monthOffset: number): string {
  if (monthOffset === 0) return "The day they joined";
  return `${monthOffset} ${monthOffset === 1 ? "month" : "months"} after joining`;
}

export async function RetentionTab({ period }: { period: ReportPeriod }) {
  const [cohortEntries, planRetention] = await Promise.all([
    listCohortRetention(period),
    listRetentionByFirstPlan(period),
  ]);

  if (cohortEntries.length === 0) {
    return (
      <EmptyState
        icon={UserCheck}
        title="No one joined in this period"
        description="Retention follows subscribers from the day they first joined. Pick a longer period to include earlier signups."
      />
    );
  }

  const curve = buildRetentionCurve(cohortEntries, RETENTION_MAX_MONTH_OFFSET);
  const cohortRows = buildCohortRows(cohortEntries, RETENTION_MAX_MONTH_OFFSET);
  const plansWithJoiners = planRetention.filter((plan) => plan.subscribers > 0);

  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Retention summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {HEADLINE_OFFSETS.map((monthOffset) => {
          const point = curve[monthOffset];
          return (
            <StatTile
              key={monthOffset}
              title={`${monthOffset}-month retention`}
              value={formatPercent(point?.rate ?? null)}
              note={
                point && point.eligible > 0
                  ? `${formatCount(point.retained)} of ${formatCount(point.eligible)} joiners still subscribed`
                  : "No one in this period has been around that long yet"
              }
            />
          );
        })}
      </section>

      <section aria-label="Retention over time" className="grid gap-4 lg:grid-cols-3">
        <ChartCard
          title="Retention curve"
          description="Share of joiners still subscribed each month after their first day, across every signup month in the period."
          className="lg:col-span-2"
        >
          <TrendChart
            format="percent"
            seriesLabel="Still subscribed"
            points={curve
              .filter((point) => point.eligible > 0)
              .map((point) => ({
                label: `M${point.monthOffset}`,
                tooltipLabel: describeOffset(point.monthOffset),
                value: point.rate,
                note: `${formatCount(point.retained)} of ${formatCount(point.eligible)} joiners`,
              }))}
          />
        </ChartCard>

        <ChartCard
          title="Still subscribed, by first plan"
          description="Joiners in this period who are subscribed today, grouped by the plan they started on."
          isEmpty={plansWithJoiners.length === 0}
          emptyDescription="No one joined in this period."
        >
          <BarList
            max={1}
            entries={plansWithJoiners.map((plan) => {
              const rate = rateOf(plan.stillSubscribed, plan.subscribers) ?? 0;
              const tenure = plan.averageDaysSubscribed === null ? "" : ` · ${formatDuration(plan.averageDaysSubscribed)} on average`;
              return {
                label: plan.planName,
                value: rate,
                display: formatPercent(rate, 0),
                note: `${formatCount(plan.stillSubscribed)} of ${formatCount(plan.subscribers)}${tenure}`,
              };
            })}
          />
        </ChartCard>
      </section>

      <ChartCard
        title="Retention by signup month"
        description="Each row is everyone who first joined that month; each column is a month after joining. A dot means that month hasn't come yet. Hover a cell for the counts."
      >
        <CohortTable rows={cohortRows} maxOffset={RETENTION_MAX_MONTH_OFFSET} />
      </ChartCard>
    </div>
  );
}
