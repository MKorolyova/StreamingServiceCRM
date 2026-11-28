import type { z } from "zod";
import type { reportPeriodSchema } from "@/validators/reports";

/** Window a report covers. No `months` means all time. */
export type ReportPeriod = z.infer<typeof reportPeriodSchema>;

export type MonthlyMovement = {
  month: string;
  isPartial: boolean;
  activeAtStart: number;
  activeAtEnd: number;
  churned: number;
  newSubscribers: number;
  /** Had subscribed before, was not subscribed at the start of the month, and is at the end. */
  returningSubscribers: number;
  /** Monthly list price of every plan open at the start of the month. */
  mrrAtStartCents: number;
  /** Monthly list price of every plan open at the end of the month. */
  mrrCents: number;
};

export type ChurnTotals = {
  cancellations: number;
  /** Days from a subscriber's first subscription to the day they left, averaged. */
  averageTenureDays: number | null;
};

export type ChurnReasonEntry = {
  reason: string;
  cancellations: number;
};

export type PlanChurnEntry = {
  planName: string;
  /** Subscribers who were on the plan at some point in the window. */
  subscribers: number;
  cancellations: number;
};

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

export type PlanRetentionEntry = {
  planName: string;
  /** Subscribers in the window whose first subscription was on this plan. */
  subscribers: number;
  stillSubscribed: number;
  /** Days subscribed across every plan since joining, averaged. */
  averageDaysSubscribed: number | null;
};

export type ChurnSummary = {
  /** Most recent month that has finished, if the window has one. */
  lastFullMonth: MonthlyMovement | null;
  /** Churned over subscribers at the start, across every finished month in the window. */
  averageMonthlyRate: number | null;
  fullMonths: number;
  subscribersLost: number;
};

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

export type RetentionPoint = {
  monthOffset: number;
  eligible: number;
  retained: number;
  rate: number | null;
};

export type CohortRow = {
  cohortMonth: string;
  size: number;
  /** One cell per month offset from 0; null where the cohort is too young to measure. */
  cells: (RetentionPoint | null)[];
};
