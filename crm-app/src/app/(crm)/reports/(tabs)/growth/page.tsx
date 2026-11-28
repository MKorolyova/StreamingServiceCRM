import type { Metadata } from "next";

import type { PageSearchParams } from "@/types/search-params";

import { GrowthTab } from "./components/growth-tab";
import { reportPeriodSchema } from "@/validators/reports";

export const metadata: Metadata = { title: "Growth · Streaming CRM" };

export default async function ReportsGrowthPage({ searchParams }: { searchParams: PageSearchParams }) {
  const period = reportPeriodSchema.parse(await searchParams);

  return <GrowthTab period={period} />;
}
