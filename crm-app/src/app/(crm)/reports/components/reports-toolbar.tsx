"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import { FilterSelect } from "@/components/filter-select";
import { Button } from "@/components/ui/button";

import { REPORT_PERIOD_MONTHS } from "@/validators/reports";

const TABS: { label: string; href: string }[] = [
  { label: "Churn", href: "/reports/churn" },
  { label: "Retention", href: "/reports/retention" },
  { label: "Growth", href: "/reports/growth" },
];

const PERIOD_OPTIONS = REPORT_PERIOD_MONTHS.map((months) => ({
  value: String(months),
  label: `Last ${months} months`,
}));

export function ReportsToolbar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const query = searchParams.toString();

  return (
    <div className="flex flex-col gap-4 border-b border-dashed sm:flex-row sm:items-end sm:justify-between">
      <nav aria-label="Report views" className="flex gap-1 overflow-x-auto">
        {TABS.map((tab) => {
          const isActive = tab.href === pathname;

          return (
            <Button
              key={tab.href}
              variant={isActive ? "default" : "ghost"}
              size="lg"
              className="h-10 px-4 font-mono text-xs font-normal tracking-[0.14em] uppercase"
              nativeButton={false}
              render={
                <Link href={query ? `${tab.href}?${query}` : tab.href} aria-current={isActive ? "page" : undefined} />
              }
            >
              {tab.label}
            </Button>
          );
        })}
      </nav>

      <div className="pb-3 sm:w-52">
        <FilterSelect param="months" label="Period" allLabel="All time" options={PERIOD_OPTIONS} />
      </div>
    </div>
  );
}
