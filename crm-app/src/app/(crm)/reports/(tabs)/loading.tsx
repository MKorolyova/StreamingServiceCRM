import { ContentSkeleton } from "../../../../components/content-skeleton";

export default function ReportsTabLoading() {
  return (
    <div aria-busy="true" aria-label="Loading report" className="flex flex-col gap-4">
      <ContentSkeleton tiles={4} charts={2} />
    </div>
  );
}
