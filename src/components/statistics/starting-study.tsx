import Link from "next/link";
import {
  countLabel,
  frequencyLabel,
  netBigBlinds,
  percentLabel,
} from "@/application/poker/statistics/presentation";
import {
  positionNames,
  type Group,
} from "@/application/poker/statistics/study";
import { decimal, formatMetric } from "@/application/poker/statistics/format";
import {
  statisticsDefinitions as definitions,
  type MetricResult,
  type StatisticsMetric,
} from "@/domain/poker/statistics/aggregate";
import { StartingMatrix } from "@/components/study/matrix";
import {
  OpportunityCount,
  ReportPanel,
  reportLink,
  reportTable,
  tabStyle,
} from "./report";

export const matrixViews = [
  ["recorded", "Hands observed"],
  ["vpip", "VPIP"],
  ["pfr", "PFR"],
  ["rfi", "RFI"],
  ["net_bb", "Net BB"],
  ["bb100", "BB/100"],
] as const;
type MatrixView = (typeof matrixViews)[number][0];

export function StartingStudy({
  matrixView,
  matrixCells,
  selected,
  selectedClass,
  positions,
  blindUnit,
  pick,
  matrixHref,
  metricHref,
  evidenceHref,
  detailedHref,
  metricTitle,
}: {
  matrixView: MatrixView;
  matrixCells: React.ComponentProps<typeof StartingMatrix>["cells"];
  selected?: string;
  selectedClass?: Group;
  positions: ReadonlyArray<readonly [string, Group]>;
  blindUnit?: string;
  pick: (
    results: MetricResult[],
    metric: StatisticsMetric,
  ) => MetricResult | undefined;
  matrixHref: (measure: MatrixView) => string;
  metricHref: (metric: StatisticsMetric) => string;
  evidenceHref: (metric: StatisticsMetric, position: string) => string;
  detailedHref: string;
  metricTitle: (metric: StatisticsMetric) => string;
}) {
  return (
    <section className="min-w-0 space-y-3">
      <ReportPanel
        title="Starting-hand matrix"
        action={
          <Link className={reportLink + " text-xs"} href={detailedHref}>
            Detailed matrix
          </Link>
        }
      >
        <nav
          aria-label="Starting-hand measure"
          className="flex flex-wrap gap-1 px-3.5 pb-2"
        >
          {matrixViews.map(([key, label]) => (
            <Link
              className={tabStyle(matrixView === key)}
              aria-current={matrixView === key ? "true" : undefined}
              key={key}
              href={matrixHref(key)}
            >
              {label}
            </Link>
          ))}
        </nav>
        <p className="px-3.5 pb-2 text-xs text-muted-foreground">
          · Unobserved <span className="mx-2">— Unavailable</span> 0 Observed
          zero
          <span className="ml-2">
            Select a class to review its hands and positions.
          </span>
        </p>
      </ReportPanel>
      <div className="grid min-w-0 items-start gap-3 min-[1450px]:grid-cols-[minmax(0,2fr)_minmax(15rem,1fr)]">
        <StartingMatrix
          selected={selected}
          cells={matrixCells}
          scrollOnSelect
        />
        {selected && (
          <section id="starting-class" className="scroll-mt-20 space-y-3">
            <ReportPanel
              title={`${selected} · ${countLabel(selectedClass?.recorded ?? 0n)} observed`}
              action={
                <Link
                  className={reportLink + " text-xs"}
                  href={metricHref("hands")}
                >
                  Supporting hands
                </Link>
              }
            >
              <div className="overflow-x-auto">
                <table className={reportTable}>
                  <thead>
                    <tr>
                      <th>Metric</th>
                      <th>Result</th>
                      <th>Sample</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(["vpip", "pfr", "rfi", "net", "bb100"] as const).map(
                      (key) => {
                        const result = pick(selectedClass?.metrics ?? [], key);
                        const isRate = definitions[key].kind === "percent";
                        return (
                          <tr key={key}>
                            <td>
                              <Link
                                className={reportLink}
                                href={metricHref(key)}
                              >
                                {key === "bb100" ? "BB/100" : metricTitle(key)}
                              </Link>
                            </td>
                            <td className="whitespace-nowrap font-semibold">
                              {result?.value ? formatMetric(result) : "—"}
                            </td>
                            <td className="text-xs text-muted-foreground">
                              {result ? (
                                isRate ? (
                                  <OpportunityCount result={result} />
                                ) : (
                                  `${countLabel(result.qualified)} covered`
                                )
                              ) : (
                                "Unavailable"
                              )}
                            </td>
                          </tr>
                        );
                      },
                    )}
                  </tbody>
                </table>
              </div>
              <p className="px-3.5 py-2 text-xs text-muted-foreground">
                Net big blinds
                {blindUnit && !blindUnit.startsWith("chips:")
                  ? ` (${blindUnit.split(":")[0]} cash)`
                  : ""}{" "}
                ·{" "}
                {decimal(
                  netBigBlinds(pick(selectedClass?.metrics ?? [], "bb100")) ??
                    null,
                )}
              </p>
            </ReportPanel>
            <ReportPanel title="Positions for this class">
              {positions.length === 0 ? (
                <p className="px-3.5 pb-3 text-xs text-muted-foreground">
                  No position evidence in this scope.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className={reportTable}>
                    <thead>
                      <tr>
                        <th>Position</th>
                        <th>Hands</th>
                        <th>RFI</th>
                        <th>Net BB</th>
                      </tr>
                    </thead>
                    <tbody>
                      {positions.map(([position, group]) => {
                        const rfi = pick(group.metrics, "rfi");
                        const net = netBigBlinds(pick(group.metrics, "bb100"));
                        return (
                          <tr key={position}>
                            <td>
                              <Link
                                className={reportLink}
                                href={evidenceHref("hands", position)}
                              >
                                {positionNames[position]}
                              </Link>
                            </td>
                            <td>{countLabel(group.recorded)}</td>
                            <td>
                              {rfi?.value ? (
                                <Link
                                  className={reportLink}
                                  href={evidenceHref("rfi", position)}
                                  title={frequencyLabel(rfi)}
                                >
                                  {percentLabel(rfi)}
                                </Link>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td>{net ? decimal(net) : "—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </ReportPanel>
          </section>
        )}
      </div>
    </section>
  );
}
