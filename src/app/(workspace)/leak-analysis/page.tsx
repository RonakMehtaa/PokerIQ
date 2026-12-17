import { OpportunitiesPage } from "@/components/diagnostics/opportunities";
import { DiagnosticsPage } from "@/components/diagnostics/page";
import type { Query } from "@/application/poker/statistics/study";
export const metadata = { title: "Leak Analysis" };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const query = await searchParams;
  return query.view === "diagnostics" || query.d || query.review ? (
    <DiagnosticsPage query={query} />
  ) : (
    <OpportunitiesPage query={query} />
  );
}
