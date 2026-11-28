import { z } from "zod";

/** Lengths of the report window the period filter offers, in months. No value means all time. */
export const REPORT_PERIOD_MONTHS = [6, 12, 24] as const;

export const reportPeriodSchema = z.object({
  months: z.coerce
    .number()
    .pipe(z.union(REPORT_PERIOD_MONTHS.map((months) => z.literal(months))))
    .optional()
    .catch(undefined),
});

export type ReportPeriod = z.infer<typeof reportPeriodSchema>;
