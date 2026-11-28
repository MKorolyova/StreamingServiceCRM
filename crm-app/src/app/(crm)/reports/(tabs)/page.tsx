import type { Metadata } from "next";

import type { PageSearchParams } from "@/types/search-params";

import { ChurnTab } from "../components/churn-tab";
import { reportPeriodSchema } from "../validators";

export const metadata: Metadata = { title: "Churn · Streaming CRM" };

export default async function ReportsChurnPage({ searchParams }: { searchParams: PageSearchParams }) {
  const period = reportPeriodSchema.parse(await searchParams);

  return <ChurnTab period={period} />;
}
