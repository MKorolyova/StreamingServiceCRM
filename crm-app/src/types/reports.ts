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
  returningSubscribers: number;
  mrrAtStartCents: number;
  mrrCents: number;
};

export type ChurnTotals = {
  cancellations: number;
  averageTenureDays: number | null;
};

export type ChurnReasonEntry = {
  reason: string;
  cancellations: number;
};

export type PlanChurnEntry = {
  planName: string;
  subscribers: number;
  cancellations: number;
};

export type CohortRetentionEntry = {
  cohortMonth: string;
  monthOffset: number;
  eligible: number;
  retained: number;
};

export type PlanRetentionEntry = {
  planName: string;
  subscribers: number;
  stillSubscribed: number;
  averageDaysSubscribed: number | null;
};

export type ChurnSummary = {
  lastFullMonth: MonthlyMovement | null;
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
  cells: (RetentionPoint | null)[];
};
