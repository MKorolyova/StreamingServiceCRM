import { type ReactNode, Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { requireAuthContext } from "@/lib/auth/auth-context";

import { PageHeader } from "../../../components/page-header";
import { ReportsToolbar } from "../components/reports-toolbar";

export default async function ReportsLayout({ children }: { children: ReactNode }) {
  const context = await requireAuthContext();
  context.requirePermission("reports.view");

  return (
    <main className="px-5 py-12 lg:px-8 lg:py-16">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-8">
        <PageHeader
          label="Reports"
          title="Who stays, who leaves"
          description="Churn, retention and growth, worked out from subscription history. Plan changes count as staying, and paused accounts count as subscribed until their plan ends."
        />

        <Suspense fallback={<Skeleton className="h-[4.5rem] w-full" />}>
          <ReportsToolbar />
        </Suspense>

        {children}
      </div>
    </main>
  );
}
