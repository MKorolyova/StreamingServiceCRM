"use client";
import { ContentError } from "../../../../components/content-error";

export default function ReportsTabError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ContentError title="We couldn't load this report" source="Reports page" error={error} retry={retry} />;
}
