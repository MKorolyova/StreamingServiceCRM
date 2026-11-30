import { redirect } from "next/navigation";

import type { PageSearchParams } from "@/types/search-params";

import { reportPeriodSchema } from "@/validators/reports";

/** Churn is the first report tab. Keep the chosen period when landing on /reports. */
export default async function ReportsPage({ searchParams }: { searchParams: PageSearchParams }) {
  const { months } = reportPeriodSchema.parse(await searchParams);

  redirect(months ? `/reports/churn?months=${months}` : "/reports/churn");
}
