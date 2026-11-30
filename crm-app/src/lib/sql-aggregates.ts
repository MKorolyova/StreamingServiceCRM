import { type SQL, type SQLWrapper, sql } from "drizzle-orm";

function conditionOrTrue(condition: SQLWrapper | undefined): SQLWrapper {
  return condition ?? sql`true`;
}

/** Rows in the group where `condition` holds. */
export function countWhere(condition: SQLWrapper | undefined): SQL<number> {
  return sql<number>`count(*) filter (where ${conditionOrTrue(condition)})`.mapWith(Number);
}

/** Sum of `value` over rows in the group where `condition` holds; null when no row matches. */
export function sumWhere(value: SQLWrapper, condition: SQLWrapper | undefined): SQL<number | null> {
  return sql<number | null>`sum(${value}) filter (where ${conditionOrTrue(condition)})`.mapWith(Number);
}

/** True when `condition` holds for any row in the group. */
export function anyWhere(condition: SQLWrapper | undefined): SQL<boolean> {
  return sql<boolean>`bool_or(${conditionOrTrue(condition)})`;
}
