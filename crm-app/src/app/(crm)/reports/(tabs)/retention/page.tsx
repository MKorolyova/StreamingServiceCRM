import type { Metadata } from "next";

import type { PageSearchParams } from "@/types/search-params";

import { RetentionTab } from "../../components/retention-tab";
import { reportPeriodSchema } from "../../validators";

export const metadata: Metadata = { title: "Retention · Streaming CRM" };

export default async function ReportsRetentionPage({ searchParams }: { searchParams: PageSearchParams }) {
  const period = reportPeriodSchema.parse(await searchParams);

  return <RetentionTab period={period} />;
}
