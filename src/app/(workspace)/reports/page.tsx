import { varianceUrl } from "@/application/poker/math/http";
import Link from "next/link";
import { StudyNav } from "@/components/study/shared";
import { Card } from "@/components/ui/card";
import { studyUrl, type Query } from "@/application/poker/statistics/study";

export const metadata = { title: "Reports" };
export default async function Reports({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const query = await searchParams;
  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <h1 className="text-3xl font-semibold tracking-tight">Reports</h1>
      <StudyNav path="/reports" query={query} />
      <Link
        href={varianceUrl(query)}
        className="inline-flex min-h-11 items-center text-sm text-primary underline"
      >
        All-in variance
      </Link>
      <Link
        href={studyUrl("/reports/profitability", query)}
        className="inline-block text-sm font-semibold text-primary underline"
      >
        Profitability and financial reports
      </Link>
      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="space-y-1 p-4">
          <Link
            href="/leak-analysis"
            className="font-semibold text-primary underline"
          >
            Study Diagnostics
          </Link>
          <p className="text-sm text-muted-foreground">
            Compare historical samples and organize supporting hands for review.
          </p>
        </Card>
        <Card className="space-y-1 p-4">
          <Link
            href="/reports/analysis"
            className="font-semibold text-primary underline"
          >
            Advanced Analysis
          </Link>
          <p className="text-sm text-muted-foreground">
            Explore completed hands, compare samples, and save custom reports.
          </p>
        </Card>
        <Card className="space-y-1 p-4">
          <Link
            href={studyUrl("/reports/positions", query)}
            className="font-semibold text-primary underline"
          >
            Positional report
          </Link>
          <p className="text-sm text-muted-foreground">
            Compare preflop positions, heads-up action position, and multiway
            action order.
          </p>
        </Card>
        <Card className="space-y-1 p-4">
          <Link
            href={studyUrl("/reports/starting-hands", query)}
            className="font-semibold text-primary underline"
          >
            Starting-hand matrix
          </Link>
          <p className="text-sm text-muted-foreground">
            Explore known hole cards by starting-hand class and inspect eligible
            evidence.
          </p>
        </Card>
      </div>
    </div>
  );
}
