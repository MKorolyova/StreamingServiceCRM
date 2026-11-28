import { cn } from "cn";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCount, formatPercent } from "@/lib/format";
import type { CohortRow } from "@/types/reports";

import { formatMonthLong, formatMonthShort } from "../../../queries";

type CohortTableProps = {
  rows: CohortRow[];
  maxOffset: number;
};

function cellBackground(rate: number): string {
  return `color-mix(in oklab, var(--primary) ${Math.round(8 + rate * 72)}%, transparent)`;
}

export function CohortTable({ rows, maxOffset }: CohortTableProps) {
  const offsets = Array.from({ length: maxOffset }, (_, index) => index + 1);

  return (
    <Table className="font-mono text-xs">
      <TableHeader>
        <TableRow>
          <TableHead className="sticky left-0 bg-card">Joined</TableHead>
          <TableHead className="text-right">Joiners</TableHead>
          {offsets.map((offset) => (
            <TableHead key={offset} className="min-w-14 text-center">
              M{offset}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.cohortMonth} className="hover:bg-transparent">
            <TableCell className="sticky left-0 bg-card uppercase">{formatMonthShort(row.cohortMonth)}</TableCell>
            <TableCell className="text-right tabular-nums">{formatCount(row.size)}</TableCell>
            {offsets.map((offset) => {
              const cell = row.cells[offset];
              if (!cell || cell.rate === null) {
                return (
                  <TableCell key={offset} className="text-center text-muted-foreground/50">
                    <span aria-label="Not measured yet">·</span>
                  </TableCell>
                );
              }

              const summary = `${formatMonthLong(row.cohortMonth)} joiners, month ${offset}: ${formatCount(cell.retained)} of ${formatCount(cell.eligible)} still subscribed`;

              return (
                <TableCell
                  key={offset}
                  title={summary}
                  className={cn(
                    "border border-background text-center tabular-nums",
                    cell.rate >= 0.7 ? "text-primary-foreground" : "text-foreground",
                  )}
                  style={{ background: cellBackground(cell.rate) }}
                >
                  {formatPercent(cell.rate, 0)}
                </TableCell>
              );
            })}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
