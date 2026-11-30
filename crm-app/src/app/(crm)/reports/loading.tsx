import { PageSkeleton } from "../../../components/page-skeleton";

export default function ReportsLoading() {
  return <PageSkeleton label="Loading reports" tiles={4} charts={2} />;
}
