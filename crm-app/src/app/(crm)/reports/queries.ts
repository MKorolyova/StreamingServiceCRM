import { format, parseISO, startOfMonth, subMonths } from "date-fns";
import { and, avg, count, countDistinct, eq, exists, gt, gte, isNull, lt, lte, min, not, notExists, or,
  type SQL,
  type SQLWrapper,
  sum,
} from "drizzle-orm";
import { alias, type AnyPgColumn } from "drizzle-orm/pg-core";
import { cacheLife, cacheTag } from "next/cache";

import { db } from "@/db";
import { plans, subscriptions } from "@/db/schema";
import { type IsoDate, toIsoDate } from "@/lib/dates";
import { anyWhere, countWhere, sumWhere } from "@/lib/sql-aggregates";
import {
  addMonthsTo,
  daysFromTo,
  earlierDateOf,
  monthOffsetSeries,
  monthSeries,
  monthStartOf,
} from "@/lib/sql-dates";
import type {
  ChurnReasonEntry,
  ChurnSummary,
  ChurnTotals,
  CohortRetentionEntry,
  CohortRow,
  GrowthSummary,
  MonthlyMovement,
  PlanChurnEntry,
  PlanRetentionEntry,
  ReportPeriod,
  RetentionPoint,
} from "@/types/reports";

export const RETENTION_MAX_MONTH_OFFSET = 12;

const NO_REASON_GIVEN = "No reason given";

const REPORT_TIME_ZONE = "America/Chicago";

/** Tag on every cached report query, for invalidating reports after subscription or plan changes. */
export const REPORTS_CACHE_TAG = "reports";

/**
 * Report queries are cached with "use cache", so the date they read is fixed when the cache entry fills
 * and the results become part of the prerendered page. "hours" keeps that date at most an hour behind.
 */
function cacheReport() {
  cacheLife("hours");
  cacheTag(REPORTS_CACHE_TAG);
}

/** Today's calendar date in the report time zone. Only call it inside a cached report query. */
function currentIsoDate(): IsoDate {
  return new Date().toLocaleDateString("en-CA", { timeZone: REPORT_TIME_ZONE });
}

function monthStartOfIsoDate(isoDate: IsoDate): IsoDate {
  return toIsoDate(startOfMonth(parseISO(isoDate)));
}

/** First day of the report window, or null for an all-time window with no subscriptions yet. */
async function findPeriodStart(period: ReportPeriod, today: IsoDate): Promise<IsoDate | null> {
  if (period.months) {
    return toIsoDate(startOfMonth(subMonths(parseISO(today), period.months - 1)));
  }

  const [row] = await db.select({ firstStart: min(subscriptions.startDate) }).from(subscriptions);
  return row?.firstStart ? monthStartOfIsoDate(row.firstStart) : null;
}

type SubscriptionDates = { startDate: AnyPgColumn; endDate: AnyPgColumn };

function isOpenOn(day: SQLWrapper | IsoDate, table: SubscriptionDates = subscriptions): SQL {
  return and(lte(table.startDate, day), or(isNull(table.endDate), gt(table.endDate, day))) as SQL;
}

function firstStartsOf() {
  return db.$with("first_starts").as(
    db
      .select({
        subscriberId: subscriptions.subscriberId,
        firstStart: min(subscriptions.startDate).as("first_start"),
      })
      .from(subscriptions)
      .groupBy(subscriptions.subscriberId),
  );
}

// ---------------------------------------------------------------------------
// Monthly movement (churn and growth)
// ---------------------------------------------------------------------------

export async function listMonthlyMovement(period: ReportPeriod): Promise<MonthlyMovement[]> {
  "use cache";
  cacheReport();

  const today = currentIsoDate();
  const periodStart = await findPeriodStart(period, today);
  if (!periodStart) return [];

  const months = monthSeries(periodStart, monthStartOfIsoDate(today));
  const monthStart = months.monthStart;
  const nextMonthStart = addMonthsTo(monthStart, 1);
  const monthEnd = earlierDateOf(nextMonthStart, today);

  const standing = db.$with("standing").as(
    db
      .select({
        standingMonth: monthStart.as("standing_month"),
        subscriberId: subscriptions.subscriberId,
        atStart: anyWhere(isOpenOn(monthStart)).as("at_start"),
        atEnd: anyWhere(isOpenOn(monthEnd)).as("at_end"),
        firstStart: min(subscriptions.startDate).as("first_start"),
      })
      .from(months.table)
      .innerJoin(subscriptions, lte(subscriptions.startDate, monthEnd))
      .groupBy(monthStart, subscriptions.subscriberId),
  );

  const openAtEnd = or(isNull(subscriptions.endDate), gt(subscriptions.endDate, monthEnd));
  const monthlyRevenue = db.$with("monthly_revenue").as(
    db
      .select({
        revenueMonth: monthStart.as("revenue_month"),
        mrrAtStartCents: sumWhere(plans.monthlyPriceCents, isOpenOn(monthStart)).as("mrr_at_start_cents"),
        mrrCents: sumWhere(plans.monthlyPriceCents, openAtEnd).as("mrr_cents"),
      })
      .from(months.table)
      .leftJoin(
        subscriptions,
        and(
          lte(subscriptions.startDate, monthEnd),
          or(isNull(subscriptions.endDate), gt(subscriptions.endDate, monthStart)),
        ),
      )
      .leftJoin(plans, eq(plans.planId, subscriptions.planId))
      .groupBy(monthStart),
  );

  const joinedThisMonth = and(not(standing.atStart), standing.atEnd);

  const rows = await db
    .with(standing, monthlyRevenue)
    .select({
      month: monthStart,
      isPartial: gt(nextMonthStart, today).mapWith(Boolean),
      activeAtStart: countWhere(standing.atStart),
      activeAtEnd: countWhere(standing.atEnd),
      churned: countWhere(and(standing.atStart, not(standing.atEnd))),
      newSubscribers: countWhere(and(joinedThisMonth, gte(standing.firstStart, monthStart))),
      returningSubscribers: countWhere(and(joinedThisMonth, lt(standing.firstStart, monthStart))),
      mrrAtStartCents: monthlyRevenue.mrrAtStartCents,
      mrrCents: monthlyRevenue.mrrCents,
    })
    .from(months.table)
    .leftJoin(standing, eq(standing.standingMonth, monthStart))
    .innerJoin(monthlyRevenue, eq(monthlyRevenue.revenueMonth, monthStart))
    .groupBy(monthStart, monthlyRevenue.mrrAtStartCents, monthlyRevenue.mrrCents)
    .orderBy(monthStart);

  return rows.map((row) => ({
    ...row,
    mrrAtStartCents: row.mrrAtStartCents ?? 0,
    mrrCents: row.mrrCents ?? 0,
  }));
}
// ---------------------------------------------------------------------------
// Growth
// ---------------------------------------------------------------------------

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
// Churn
//Churn events: a subscription that ended without another one taking over
// ---------------------------------------------------------------------------

const laterSubscriptions = alias(subscriptions, "later_subscriptions");

function churnEventsOf(periodStart: IsoDate, today: IsoDate) {
  const firstStarts = firstStartsOf();

  const takenOver = db
    .select({ subscriberId: laterSubscriptions.subscriberId })
    .from(laterSubscriptions)
    .where(
      and(
        eq(laterSubscriptions.subscriberId, subscriptions.subscriberId),
        isOpenOn(subscriptions.endDate, laterSubscriptions),
      ),
    );

  const churnEvents = db.$with("churn_events").as(
    db
      .select({
        subscriberId: subscriptions.subscriberId,
        planId: subscriptions.planId,
        cancelReason: subscriptions.cancelReason,
        tenureDays: daysFromTo(firstStarts.firstStart, subscriptions.endDate).as("tenure_days"),
      })
      .from(subscriptions)
      .innerJoin(firstStarts, eq(firstStarts.subscriberId, subscriptions.subscriberId))
      .where(
        and(
          gte(subscriptions.endDate, periodStart),
          lte(subscriptions.endDate, today),
          notExists(takenOver),
        ),
      ),
  );

  return { firstStarts, churnEvents };
}

export async function getChurnTotals(period: ReportPeriod): Promise<ChurnTotals> {
  "use cache";
  cacheReport();

  const today = currentIsoDate();
  const periodStart = await findPeriodStart(period, today);
  if (!periodStart) return { cancellations: 0, averageTenureDays: null };

  const { firstStarts, churnEvents } = churnEventsOf(periodStart, today);
  const [row] = await db
    .with(firstStarts, churnEvents)
    .select({
      cancellations: count(),
      averageTenureDays: avg(churnEvents.tenureDays).mapWith(Number),
    })
    .from(churnEvents);

  return row ?? { cancellations: 0, averageTenureDays: null };
}

export async function listChurnReasons(period: ReportPeriod): Promise<ChurnReasonEntry[]> {
  "use cache";
  cacheReport();

  const today = currentIsoDate();
  const periodStart = await findPeriodStart(period, today);
  if (!periodStart) return [];

  const { firstStarts, churnEvents } = churnEventsOf(periodStart, today);
  const rows = await db
    .with(firstStarts, churnEvents)
    .select({ cancelReason: churnEvents.cancelReason, cancellations: count() })
    .from(churnEvents)
    .groupBy(churnEvents.cancelReason);

  const cancellationsByReason = new Map<string, number>();
  for (const row of rows) {
    const reason = row.cancelReason?.trim() || NO_REASON_GIVEN;
    cancellationsByReason.set(reason, (cancellationsByReason.get(reason) ?? 0) + row.cancellations);
  }

  return [...cancellationsByReason.entries()]
    .map(([reason, cancellations]) => ({ reason, cancellations }))
    .sort((first, second) => second.cancellations - first.cancellations || first.reason.localeCompare(second.reason));
}

export async function listChurnByPlan(period: ReportPeriod): Promise<PlanChurnEntry[]> {
  "use cache";
  cacheReport();

  const today = currentIsoDate();
  const periodStart = (await findPeriodStart(period, today)) ?? today;
  const { firstStarts, churnEvents } = churnEventsOf(periodStart, today);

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
          or(isNull(subscriptions.endDate), gte(subscriptions.endDate, periodStart)),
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

  const rows = await db
    .with(firstStarts, churnEvents, planExposure, planChurn)
    .select({
      planName: plans.name,
      subscribers: planExposure.subscribers,
      cancellations: planChurn.cancellations,
    })
    .from(plans)
    .leftJoin(planExposure, eq(planExposure.planId, plans.planId))
    .leftJoin(planChurn, eq(planChurn.planId, plans.planId))
    .orderBy(plans.monthlyPriceCents, plans.name);

  return rows.map((row) => ({
    planName: row.planName,
    subscribers: row.subscribers ?? 0,
    cancellations: row.cancellations ?? 0,
  }));
}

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
// Retention
// ---------------------------------------------------------------------------

/** Retention of each signup cohort in the window, checked on each subscriber's own monthly anniversary. */
export async function listCohortRetention(period: ReportPeriod): Promise<CohortRetentionEntry[]> {
  "use cache";
  cacheReport();

  const today = currentIsoDate();
  const periodStart = await findPeriodStart(period, today);
  if (!periodStart) return [];

  const firstStarts = firstStartsOf();
  const offsets = monthOffsetSeries(RETENTION_MAX_MONTH_OFFSET);
  const checkDate = addMonthsTo(firstStarts.firstStart, offsets.monthOffset);

  const checkpoints = db.$with("checkpoints").as(
    db
      .select({
        subscriberId: firstStarts.subscriberId,
        cohortMonth: monthStartOf(firstStarts.firstStart).as("cohort_month"),
        monthOffset: offsets.monthOffset.as("month_offset"),
        checkDate: checkDate.as("check_date"),
      })
      .from(firstStarts)
      .crossJoin(offsets.table)
      .where(and(gte(firstStarts.firstStart, periodStart), lte(checkDate, today))),
  );

  const subscribedAtCheckpoint = db
    .select({ subscriberId: subscriptions.subscriberId })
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
      cohortMonth: checked.cohortMonth,
      monthOffset: checked.monthOffset,
      eligible: count(),
      retained: countWhere(checked.isRetained),
    })
    .from(checked)
    .groupBy(checked.cohortMonth, checked.monthOffset)
    .orderBy(checked.cohortMonth, checked.monthOffset);
}

export async function listRetentionByFirstPlan(period: ReportPeriod): Promise<PlanRetentionEntry[]> {
  "use cache";
  cacheReport();

  const today = currentIsoDate();
  const periodStart = (await findPeriodStart(period, today)) ?? today;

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

  const subscribedDays = db.$with("subscribed_days").as(
    db
      .select({
        subscriberId: subscriptions.subscriberId,
        days: sum(daysFromTo(subscriptions.startDate, earlierDateOf(subscriptions.endDate, today)))
          .mapWith(Number)
          .as("days_subscribed"),
      })
      .from(subscriptions)
      .where(lte(subscriptions.startDate, today))
      .groupBy(subscriptions.subscriberId),
  );

  const subscribedToday = db
    .select({ subscriberId: subscriptions.subscriberId })
    .from(subscriptions)
    .where(and(eq(subscriptions.subscriberId, firstSubscriptions.subscriberId), isOpenOn(today)));

  const standing = db.$with("standing").as(
    db
      .select({
        subscriberId: firstSubscriptions.subscriberId,
        planId: firstSubscriptions.planId,
        isSubscribed: exists(subscribedToday).as("is_subscribed"),
        daysSubscribed: subscribedDays.days,
      })
      .from(firstSubscriptions)
      .innerJoin(subscribedDays, eq(subscribedDays.subscriberId, firstSubscriptions.subscriberId))
      .where(
        and(
          gte(firstSubscriptions.firstStart, periodStart),
          lte(firstSubscriptions.firstStart, today),
        ),
      ),
  );

  return db
    .with(firstSubscriptions, subscribedDays, standing)
    .select({
      planName: plans.name,
      subscribers: count(standing.subscriberId),
      stillSubscribed: countWhere(standing.isSubscribed),
      averageDaysSubscribed: avg(standing.daysSubscribed).mapWith(Number),
    })
    .from(plans)
    .leftJoin(standing, eq(standing.planId, plans.planId))
    .groupBy(plans.planId, plans.name, plans.monthlyPriceCents)
    .orderBy(plans.monthlyPriceCents, plans.name);
}
/** Retention by months since joining, pooled across every cohort old enough to be measured. */
export function buildRetentionCurve(entries: CohortRetentionEntry[], maxOffset: number): RetentionPoint[] {
  return Array.from({ length: maxOffset + 1 }, (_, monthOffset) => {
    const atOffset = entries.filter((entry) => entry.monthOffset === monthOffset);
    const eligible = atOffset.reduce((total, entry) => total + entry.eligible, 0);
    const retained = atOffset.reduce((total, entry) => total + entry.retained, 0);
    return { monthOffset, eligible, retained, rate: rateOf(retained, eligible) };
  });
}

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

