import { format, parseISO } from "date-fns";
import {
  and,
  count,
  countDistinct,
  desc,
  eq,
  exists,
  gt,
  gte,
  isNull,
  lt,
  lte,
  min,
  not,
  notExists,
  or,
  type SQL,
  sql,
  type SQLWrapper,
  sum,
} from "drizzle-orm";
import { alias, type AnyPgColumn } from "drizzle-orm/pg-core";

import { db } from "@/db";
import { plans, subscriptions } from "@/db/schema";

import type { ReportPeriod } from "./validators";

export const RETENTION_MAX_MONTH_OFFSET = 12;

const today = sql<string>`current_date`;

type SubscriptionDates = { startDate: AnyPgColumn; endDate: AnyPgColumn };

function isOpenOn(day: SQLWrapper, table: SubscriptionDates = subscriptions): SQL | undefined {
  return and(lte(table.startDate, day), or(isNull(table.endDate), gt(table.endDate, day)));
}

function countWhere(condition: SQL | SQLWrapper | undefined): SQL<number> {
  return sql<number>`count(*) filter (where ${condition})`.mapWith(Number);
}

function zeroIfNull(value: SQLWrapper): SQL<number> {
  return sql<number>`coalesce(${value}, 0)`.mapWith(Number);
}

function averageOf(value: SQLWrapper): SQL<number | null> {
  return sql<number | null>`avg(${value})::float8`;
}

function periodStartOf(period: ReportPeriod): SQL<string> {
  if (period.months) {
    return sql<string>`(date_trunc('month', ${today}) - make_interval(months => ${period.months - 1}::int))::date`;
  }
  const firstMonth = db
    .select({ firstMonth: sql<string>`date_trunc('month', ${min(subscriptions.startDate)})::date` })
    .from(subscriptions);
  return sql<string>`${firstMonth}`;
}

// ---------------------------------------------------------------------------
// Monthly movement (churn and growth)
// ---------------------------------------------------------------------------

export type MonthlyMovement = {
  /** First day of the month, as YYYY-MM-DD. */
  month: string;
  /** True for the current month, which only runs to today. */
  isPartial: boolean;
  activeAtStart: number;
  activeAtEnd: number;
  /** Subscribed at the start of the month and not at the end. */
  churned: number;
  /** First subscription ever started this month. */
  newSubscribers: number;
  /** Had subscribed before, was not subscribed at the start of the month, and is at the end. */
  returningSubscribers: number;
  /** Monthly list price of every plan open at the start of the month. */
  mrrAtStartCents: number;
  /** Monthly list price of every plan open at the end of the month. */
  mrrCents: number;
};

export async function listMonthlyMovement(period: ReportPeriod): Promise<MonthlyMovement[]> {
  const seriesMonth = sql`series_month`;
  const nextMonth = sql`(${seriesMonth} + interval '1 month')::date`;

  const reportMonths = db.$with("report_months").as(
    db
      .select({
        monthStart: sql<string>`${seriesMonth}::date`.as("month_start"),
        monthEnd: sql<string>`least(${nextMonth}, ${today})`.as("month_end"),
        isPartial: sql<boolean>`${nextMonth} > ${today}`.as("is_partial"),
      })
      .from(
        sql`generate_series(${periodStartOf(period)}, date_trunc('month', ${today})::date, interval '1 month') as ${seriesMonth}`,
      ),
  );

  const standing = db.$with("standing").as(
    db
      .select({
        standingMonth: sql<string>`${reportMonths.monthStart}`.as("standing_month"),
        subscriberId: subscriptions.subscriberId,
        atStart: sql<boolean>`bool_or(${isOpenOn(reportMonths.monthStart)})`.as("at_start"),
        atEnd: sql<boolean>`bool_or(${isOpenOn(reportMonths.monthEnd)})`.as("at_end"),
        firstStart: min(subscriptions.startDate).as("first_start"),
      })
      .from(reportMonths)
      .innerJoin(subscriptions, lte(subscriptions.startDate, reportMonths.monthEnd))
      .groupBy(reportMonths.monthStart, subscriptions.subscriberId),
  );

  const openAtEnd = or(isNull(subscriptions.endDate), gt(subscriptions.endDate, reportMonths.monthEnd));
  const monthlyRevenue = db.$with("monthly_revenue").as(
    db
      .select({
        revenueMonth: sql<string>`${reportMonths.monthStart}`.as("revenue_month"),
        mrrAtStartCents: zeroIfNull(
          sql`sum(${plans.monthlyPriceCents}) filter (where ${isOpenOn(reportMonths.monthStart)})`,
        ).as("mrr_at_start_cents"),
        mrrCents: zeroIfNull(sql`sum(${plans.monthlyPriceCents}) filter (where ${openAtEnd})`).as("mrr_cents"),
      })
      .from(reportMonths)
      .leftJoin(
        subscriptions,
        and(
          lte(subscriptions.startDate, reportMonths.monthEnd),
          or(isNull(subscriptions.endDate), gt(subscriptions.endDate, reportMonths.monthStart)),
        ),
      )
      .leftJoin(plans, eq(plans.planId, subscriptions.planId))
      .groupBy(reportMonths.monthStart),
  );

  const joinedThisMonth = and(not(standing.atStart), standing.atEnd);

  return db
    .with(reportMonths, standing, monthlyRevenue)
    .select({
      month: sql<string>`to_char(${reportMonths.monthStart}, 'YYYY-MM-DD')`,
      isPartial: reportMonths.isPartial,
      activeAtStart: countWhere(standing.atStart),
      activeAtEnd: countWhere(standing.atEnd),
      churned: countWhere(and(standing.atStart, not(standing.atEnd))),
      newSubscribers: countWhere(and(joinedThisMonth, gte(standing.firstStart, reportMonths.monthStart))),
      returningSubscribers: countWhere(and(joinedThisMonth, lt(standing.firstStart, reportMonths.monthStart))),
      mrrAtStartCents: monthlyRevenue.mrrAtStartCents,
      mrrCents: monthlyRevenue.mrrCents,
    })
    .from(reportMonths)
    .leftJoin(standing, eq(standing.standingMonth, reportMonths.monthStart))
    .innerJoin(monthlyRevenue, eq(monthlyRevenue.revenueMonth, reportMonths.monthStart))
    .groupBy(
      reportMonths.monthStart,
      reportMonths.isPartial,
      monthlyRevenue.mrrAtStartCents,
      monthlyRevenue.mrrCents,
    )
    .orderBy(reportMonths.monthStart);
}

// ---------------------------------------------------------------------------
// Churn events: a subscription that ended without another one taking over
// ---------------------------------------------------------------------------

const laterSubscriptions = alias(subscriptions, "later_subscriptions");
const earliestSubscriptions = alias(subscriptions, "earliest_subscriptions");

function churnEventsOf(period: ReportPeriod) {
  const firstStart = db
    .select({ firstStart: min(earliestSubscriptions.startDate) })
    .from(earliestSubscriptions)
    .where(eq(earliestSubscriptions.subscriberId, subscriptions.subscriberId));

  const takenOver = db
    .select({ found: sql`1` })
    .from(laterSubscriptions)
    .where(
      and(
        eq(laterSubscriptions.subscriberId, subscriptions.subscriberId),
        isOpenOn(subscriptions.endDate, laterSubscriptions),
      ),
    );

  return db.$with("churn_events").as(
    db
      .select({
        subscriberId: subscriptions.subscriberId,
        planId: subscriptions.planId,
        reason: sql<string>`coalesce(nullif(trim(${subscriptions.cancelReason}), ''), 'No reason given')`.as("reason"),
        tenureDays: sql<number>`${subscriptions.endDate} - ${firstStart}`.as("tenure_days"),
      })
      .from(subscriptions)
      .where(
        and(
          gte(subscriptions.endDate, periodStartOf(period)),
          lte(subscriptions.endDate, today),
          notExists(takenOver),
        ),
      ),
  );
}

export type ChurnTotals = {
  cancellations: number;
  /** Days from a subscriber's first subscription to the day they left, averaged. */
  averageTenureDays: number | null;
};

export async function getChurnTotals(period: ReportPeriod): Promise<ChurnTotals> {
  const churnEvents = churnEventsOf(period);
  const [row] = await db
    .with(churnEvents)
    .select({ cancellations: count(), averageTenureDays: averageOf(churnEvents.tenureDays) })
    .from(churnEvents);

  return row ?? { cancellations: 0, averageTenureDays: null };
}

export type ChurnReasonEntry = {
  reason: string;
  cancellations: number;
};

export async function listChurnReasons(period: ReportPeriod): Promise<ChurnReasonEntry[]> {
  const churnEvents = churnEventsOf(period);
  return db
    .with(churnEvents)
    .select({ reason: churnEvents.reason, cancellations: count() })
    .from(churnEvents)
    .groupBy(churnEvents.reason)
    .orderBy(desc(count()), churnEvents.reason);
}

export type PlanChurnEntry = {
  planName: string;
  /** Subscribers who were on the plan at some point in the window. */
  subscribers: number;
  cancellations: number;
};

export async function listChurnByPlan(period: ReportPeriod): Promise<PlanChurnEntry[]> {
  const churnEvents = churnEventsOf(period);

  const planExposure = db.$with("plan_exposure").as(
    db
      .select({
        planId: subscriptions.planId,
        subscribers: countDistinct(subscriptions.subscriberId).as("exposed_subscribers"),
      })
      .from(subscriptions)
      .where(
        and(
          lte(subscriptions.startDate, today),
          or(isNull(subscriptions.endDate), gte(subscriptions.endDate, periodStartOf(period))),
        ),
      )
      .groupBy(subscriptions.planId),
  );

  const planChurn = db.$with("plan_churn").as(
    db
      .select({ planId: churnEvents.planId, cancellations: count().as("plan_cancellations") })
      .from(churnEvents)
      .groupBy(churnEvents.planId),
  );

  return db
    .with(churnEvents, planExposure, planChurn)
    .select({
      planName: plans.name,
      subscribers: zeroIfNull(planExposure.subscribers),
      cancellations: zeroIfNull(planChurn.cancellations),
    })
    .from(plans)
    .leftJoin(planExposure, eq(planExposure.planId, plans.planId))
    .leftJoin(planChurn, eq(planChurn.planId, plans.planId))
    .orderBy(plans.monthlyPriceCents, plans.name);
}

// ---------------------------------------------------------------------------
// Retention
// ---------------------------------------------------------------------------

export type CohortRetentionEntry = {
  /** First day of the month the cohort first subscribed in, as YYYY-MM-DD. */
  cohortMonth: string;
  /** Months since each subscriber's first day. */
  monthOffset: number;
  /** Cohort members who joined at least this many months ago. */
  eligible: number;
  /** Eligible members who were subscribed exactly this many months after their first day. */
  retained: number;
};

/** Retention of each signup cohort in the window, checked on each subscriber's own monthly anniversary. */
export async function listCohortRetention(period: ReportPeriod): Promise<CohortRetentionEntry[]> {
  const firstStarts = db.$with("first_starts").as(
    db
      .select({
        subscriberId: subscriptions.subscriberId,
        firstStart: min(subscriptions.startDate).as("first_start"),
      })
      .from(subscriptions)
      .groupBy(subscriptions.subscriberId),
  );

  const seriesOffset = sql`series_offset`;
  const checkDate = sql<string>`(${firstStarts.firstStart} + make_interval(months => ${seriesOffset}))::date`;

  const checkpoints = db.$with("checkpoints").as(
    db
      .select({
        subscriberId: firstStarts.subscriberId,
        cohortMonth: sql<string>`date_trunc('month', ${firstStarts.firstStart})::date`.as("cohort_month"),
        monthOffset: sql<number>`${seriesOffset}`.as("month_offset"),
        checkDate: checkDate.as("check_date"),
      })
      .from(firstStarts)
      .crossJoin(sql`generate_series(0, ${RETENTION_MAX_MONTH_OFFSET}::int) as ${seriesOffset}`)
      .where(and(gte(firstStarts.firstStart, periodStartOf(period)), lte(checkDate, today))),
  );

  const subscribedAtCheckpoint = db
    .select({ found: sql`1` })
    .from(subscriptions)
    .where(and(eq(subscriptions.subscriberId, checkpoints.subscriberId), isOpenOn(checkpoints.checkDate)));

  const checked = db.$with("checked").as(
    db
      .select({
        cohortMonth: checkpoints.cohortMonth,
        monthOffset: checkpoints.monthOffset,
        isRetained: exists(subscribedAtCheckpoint).as("is_retained"),
      })
      .from(checkpoints),
  );

  return db
    .with(firstStarts, checkpoints, checked)
    .select({
      cohortMonth: sql<string>`to_char(${checked.cohortMonth}, 'YYYY-MM-DD')`,
      monthOffset: checked.monthOffset,
      eligible: count(),
      retained: countWhere(checked.isRetained),
    })
    .from(checked)
    .groupBy(checked.cohortMonth, checked.monthOffset)
    .orderBy(checked.cohortMonth, checked.monthOffset);
}

export type PlanRetentionEntry = {
  planName: string;
  /** Subscribers in the window whose first subscription was on this plan. */
  subscribers: number;
  stillSubscribed: number;
  /** Days subscribed across every plan since joining, averaged. */
  averageDaysSubscribed: number | null;
};

export async function listRetentionByFirstPlan(period: ReportPeriod): Promise<PlanRetentionEntry[]> {
  const firstSubscriptions = db.$with("first_subscriptions").as(
    db
      .selectDistinctOn([subscriptions.subscriberId], {
        subscriberId: subscriptions.subscriberId,
        planId: subscriptions.planId,
        firstStart: subscriptions.startDate,
      })
      .from(subscriptions)
      .orderBy(subscriptions.subscriberId, subscriptions.startDate),
  );

  const subscribedToday = db
    .select({ found: sql`1` })
    .from(subscriptions)
    .where(and(eq(subscriptions.subscriberId, firstSubscriptions.subscriberId), isOpenOn(today)));

  const daysSubscribed = db
    .select({
      days: sum(
        sql`greatest(least(coalesce(${subscriptions.endDate}, ${today}), ${today}) - ${subscriptions.startDate}, 0)`,
      ),
    })
    .from(subscriptions)
    .where(eq(subscriptions.subscriberId, firstSubscriptions.subscriberId));

  const standing = db.$with("standing").as(
    db
      .select({
        subscriberId: firstSubscriptions.subscriberId,
        planId: firstSubscriptions.planId,
        isSubscribed: exists(subscribedToday).as("is_subscribed"),
        daysSubscribed: sql<number>`${daysSubscribed}`.as("days_subscribed"),
      })
      .from(firstSubscriptions)
      .where(
        and(
          gte(firstSubscriptions.firstStart, periodStartOf(period)),
          lte(firstSubscriptions.firstStart, today),
        ),
      ),
  );

  return db
    .with(firstSubscriptions, standing)
    .select({
      planName: plans.name,
      subscribers: count(standing.subscriberId),
      stillSubscribed: countWhere(standing.isSubscribed),
      averageDaysSubscribed: averageOf(standing.daysSubscribed),
    })
    .from(plans)
    .leftJoin(standing, eq(standing.planId, plans.planId))
    .groupBy(plans.planId, plans.name, plans.monthlyPriceCents)
    .orderBy(plans.monthlyPriceCents, plans.name);
}

// ---------------------------------------------------------------------------
// Derived metrics: pure math over the rows above, no database access
// ---------------------------------------------------------------------------

export function rateOf(part: number, whole: number): number | null {
  return whole > 0 ? part / whole : null;
}

export function formatMonthShort(isoMonth: string): string {
  return format(parseISO(isoMonth), "MMM yy");
}

export function formatMonthLong(isoMonth: string): string {
  return format(parseISO(isoMonth), "MMMM yyyy");
}

/** Month label for a tooltip, marking the current month as unfinished. */
export function formatMovementMonth(month: MonthlyMovement): string {
  const label = formatMonthLong(month.month);
  return month.isPartial ? `${label} (so far)` : label;
}

export function churnRateOf(month: MonthlyMovement): number | null {
  return rateOf(month.churned, month.activeAtStart);
}

// ---------------------------------------------------------------------------
// Churn
// ---------------------------------------------------------------------------

export type ChurnSummary = {
  /** Most recent month that has finished, if the window has one. */
  lastFullMonth: MonthlyMovement | null;
  /** Churned over subscribers at the start, across every finished month in the window. */
  averageMonthlyRate: number | null;
  fullMonths: number;
  subscribersLost: number;
};

export function summarizeChurn(months: MonthlyMovement[]): ChurnSummary {
  const fullMonths = months.filter((month) => !month.isPartial);
  const churnedInFullMonths = fullMonths.reduce((total, month) => total + month.churned, 0);
  const startingInFullMonths = fullMonths.reduce((total, month) => total + month.activeAtStart, 0);

  return {
    lastFullMonth: fullMonths.at(-1) ?? null,
    averageMonthlyRate: rateOf(churnedInFullMonths, startingInFullMonths),
    fullMonths: fullMonths.length,
    subscribersLost: months.reduce((total, month) => total + month.churned, 0),
  };
}

// ---------------------------------------------------------------------------
// Growth
// ---------------------------------------------------------------------------

export type GrowthSummary = {
  firstMonth: MonthlyMovement;
  activeAtStart: number;
  activeNow: number;
  netChange: number;
  growthRate: number | null;
  newSubscribers: number;
  returningSubscribers: number;
  churned: number;
  mrrAtStartCents: number;
  mrrNowCents: number;
};

export function summarizeGrowth(months: MonthlyMovement[]): GrowthSummary | null {
  const firstMonth = months.at(0);
  const lastMonth = months.at(-1);
  if (!firstMonth || !lastMonth) return null;

  return {
    firstMonth,
    activeAtStart: firstMonth.activeAtStart,
    activeNow: lastMonth.activeAtEnd,
    netChange: lastMonth.activeAtEnd - firstMonth.activeAtStart,
    growthRate: rateOf(lastMonth.activeAtEnd - firstMonth.activeAtStart, firstMonth.activeAtStart),
    newSubscribers: months.reduce((total, month) => total + month.newSubscribers, 0),
    returningSubscribers: months.reduce((total, month) => total + month.returningSubscribers, 0),
    churned: months.reduce((total, month) => total + month.churned, 0),
    mrrAtStartCents: firstMonth.mrrAtStartCents,
    mrrNowCents: lastMonth.mrrCents,
  };
}

// ---------------------------------------------------------------------------
// Retention
// ---------------------------------------------------------------------------

export type RetentionPoint = {
  monthOffset: number;
  eligible: number;
  retained: number;
  rate: number | null;
};

/** Retention by months since joining, pooled across every cohort old enough to be measured. */
export function buildRetentionCurve(entries: CohortRetentionEntry[], maxOffset: number): RetentionPoint[] {
  return Array.from({ length: maxOffset + 1 }, (_, monthOffset) => {
    const atOffset = entries.filter((entry) => entry.monthOffset === monthOffset);
    const eligible = atOffset.reduce((total, entry) => total + entry.eligible, 0);
    const retained = atOffset.reduce((total, entry) => total + entry.retained, 0);
    return { monthOffset, eligible, retained, rate: rateOf(retained, eligible) };
  });
}

export type CohortRow = {
  cohortMonth: string;
  size: number;
  /** One cell per month offset from 0; null where the cohort is too young to measure. */
  cells: (RetentionPoint | null)[];
};

export function buildCohortRows(entries: CohortRetentionEntry[], maxOffset: number): CohortRow[] {
  const byCohort = Map.groupBy(entries, (entry) => entry.cohortMonth);

  return [...byCohort.entries()]
    .map(([cohortMonth, cohortEntries]) => {
      const byOffset = new Map(cohortEntries.map((entry) => [entry.monthOffset, entry]));
      const cells = Array.from({ length: maxOffset + 1 }, (_, monthOffset) => {
        const entry = byOffset.get(monthOffset);
        if (!entry) return null;
        return {
          monthOffset,
          eligible: entry.eligible,
          retained: entry.retained,
          rate: rateOf(entry.retained, entry.eligible),
        };
      });
      return { cohortMonth, size: byOffset.get(0)?.eligible ?? 0, cells };
    })
    .sort((first, second) => second.cohortMonth.localeCompare(first.cohortMonth));
}
