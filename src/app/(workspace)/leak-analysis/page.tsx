import { DiagnosticsPage } from "@/components/diagnostics/page";
import type { Query } from "@/application/poker/statistics/study";
export const metadata = { title: "Study Diagnostics" };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  return <DiagnosticsPage query={await searchParams} />;
}
