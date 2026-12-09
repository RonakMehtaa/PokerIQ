import type { Metadata } from "next";
import {
  ArrowRight,
  CalendarDays,
  ChartNoAxesCombined,
  Layers,
  Upload,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PreviewChart } from "@/components/workspace/preview-chart";

export const metadata: Metadata = { title: "Overview" };

const summary = [
  { label: "Hands recorded", value: "1,280", icon: Layers },
  { label: "Sessions played", value: "12", icon: CalendarDays },
  { label: "Cash net result", value: "+$640", icon: Wallet },
  { label: "Cash win rate", value: "+5.0 BB/100", icon: ChartNoAxesCombined },
];

const exampleSessions = [
  {
    date: "Nov 30",
    stakes: "$0.50 / $1",
    hands: 152,
    result: "+$115",
    positive: true,
  },
  {
    date: "Nov 28",
    stakes: "$0.50 / $1",
    hands: 98,
    result: "+$85",
    positive: true,
  },
  {
    date: "Nov 26",
    stakes: "$0.50 / $1",
    hands: 107,
    result: "−$15",
    positive: false,
  },
];

export default function OverviewPage() {
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Overview</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Review completed sessions and hands from your study library.
          </p>
        </div>
        <Link href="/import-data" className={buttonVariants()}>
          <Upload size={16} aria-hidden="true" />
          Import Data
        </Link>
      </div>

      <section aria-labelledby="preview-title" className="mt-8">
        <h2
          id="preview-title"
          className="text-sm font-medium text-muted-foreground"
        >
          Preview with synthetic data
        </h2>
        <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
          {summary.map(({ label, value, icon: Icon }) => (
            <Card key={label} aria-label={label} className="px-4 py-4 sm:px-5">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Icon
                  size={16}
                  className="shrink-0 text-primary"
                  aria-hidden="true"
                />
                <span>{label}</span>
              </div>
              <p className="mt-2.5 text-xl font-semibold tracking-tight tabular-nums sm:text-2xl">
                {value}
              </p>
            </Card>
          ))}
        </div>

        <div className="mt-4 grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
          <Card aria-labelledby="cash-chart" className="min-w-0 p-4 sm:p-5">
            <h3 id="cash-chart" className="font-semibold">
              Cash performance
            </h3>
            <p className="mt-1 mb-5 text-sm text-muted-foreground">
              Cumulative net result in USD
            </p>
            <PreviewChart />
          </Card>
          <Card
            aria-labelledby="recent-sessions"
            className="min-w-0 p-4 sm:p-5"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h3 id="recent-sessions" className="font-semibold">
                Recent sessions
              </h3>
              <Link
                href="/sessions"
                className="inline-flex items-center gap-1 rounded text-sm font-medium text-primary hover:underline"
              >
                All sessions <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm whitespace-nowrap tabular-nums">
                <caption className="sr-only">
                  Recent example cash sessions
                </caption>
                <thead className="text-muted-foreground">
                  <tr>
                    <th scope="col" className="py-2 pr-3 font-medium">
                      Date
                    </th>
                    <th scope="col" className="py-2 pr-3 font-medium">
                      Stakes
                    </th>
                    <th
                      scope="col"
                      className="py-2 pr-3 text-right font-medium"
                    >
                      Hands
                    </th>
                    <th scope="col" className="py-2 text-right font-medium">
                      Net
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {exampleSessions.map(
                    ({ date, stakes, hands, result, positive }) => (
                      <tr key={date} className="border-t border-border">
                        <td className="py-3 pr-3">{date}</td>
                        <td className="py-3 pr-3 text-muted-foreground">
                          {stakes}
                        </td>
                        <td className="py-3 pr-3 text-right">{hands}</td>
                        <td
                          className={
                            positive
                              ? "py-3 text-right text-primary"
                              : "py-3 text-right text-destructive"
                          }
                        >
                          {result}
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </section>
    </>
  );
}
