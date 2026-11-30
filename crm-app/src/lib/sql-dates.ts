import { type SQL, type SQLWrapper, sql } from "drizzle-orm";

export function utcWeekdayOf(timestamp: SQLWrapper): SQL<number> {
  return sql<number>`(extract(isodow from ${timestamp} at time zone 'UTC')::int - 1)`.mapWith(Number);
}

export function utcHourOf(timestamp: SQLWrapper): SQL<number> {
  return sql<number>`extract(hour from ${timestamp} at time zone 'UTC')::int`.mapWith(Number);
}

export function addMinutesTo(timestamp: SQLWrapper, minutes: SQLWrapper): SQL<Date> {
  return sql<Date>`(${timestamp} + make_interval(mins => ${minutes}::int))`;
}

export function addDaysTo(date: SQLWrapper, days: number): SQL<string> {
  return sql<string>`(${date} + ${days}::int)`;
}

export function daysFromTo(startDate: SQLWrapper, endDate: SQLWrapper): SQL<number> {
  return sql<number>`(coalesce(${endDate}, current_date) - ${startDate})`.mapWith(Number);
}

export function daysApart(firstDate: SQLWrapper, secondDate: SQLWrapper): SQL<number> {
  return sql<number>`abs(${firstDate} - ${secondDate})`.mapWith(Number);
}

export function monthStartOf(date: SQLWrapper): SQL<string> {
  return sql<string>`date_trunc('month', ${date}::timestamp)::date`;
}

export function addMonthsTo(date: SQLWrapper, months: SQLWrapper | number): SQL<string> {
  return sql<string>`(${date} + make_interval(months => ${months}::int))::date`;
}

/** The earlier of two dates; a null date is ignored. */
export function earlierDateOf(firstDate: SQLWrapper | string, secondDate: SQLWrapper | string): SQL<string> {
  return sql<string>`least(${firstDate}::date, ${secondDate}::date)`;
}

/** One row per first-of-month from `firstMonth` through `lastMonth`, to select or join from. */
export function monthSeries(firstMonth: string, lastMonth: string) {
  return {
    table: sql`generate_series(${firstMonth}::timestamp, ${lastMonth}::timestamp, interval '1 month') as month_series(month_start)`,
    monthStart: sql<string>`month_series.month_start::date`,
  };
}

/** One row per month offset from 0 through `maxOffset`, to select or join from. */
export function monthOffsetSeries(maxOffset: number) {
  return {
    table: sql`generate_series(0, ${maxOffset}::int) as month_offset_series(month_offset)`,
    monthOffset: sql<number>`month_offset_series.month_offset`.mapWith(Number),
  };
}
