import Link from "next/link";
import { Suspense } from "react";
import { analyticalUrl } from "@/application/poker/analytics/scope";
import { fraction } from "@/application/poker/analysis/report";
import { decimal } from "@/application/poker/statistics/format";
import { money, moneyRatio } from "@/application/poker/finance/report";
import { replayUrl } from "@/application/poker/replay/queue";
import {
  assessmentControls,
  assessmentScope,
} from "@/application/poker/intelligence/scope";
import {
  findingReport,
  gameAssessment,
} from "@/application/poker/intelligence/service";
import {
  evidenceLabel,
  type Finding,
  type Finance,
  type Scope,
} from "@/application/poker/intelligence/model";
import { ImportError } from "@/application/poker/imports/model";
import type { Query } from "@/application/poker/statistics/study";
import { statistics } from "@/application/poker/statistics/http";
import {
  AnalyticalHeader,
  ScopeControls,
  tableStyles,
} from "@/components/analytics/scope";
import { ContinueEvidence } from "@/components/analytics/readiness";
import { reportLink, tabStyle } from "@/components/statistics/report";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { inputClass } from "@/components/study/shared";

const path = "/statistics";
const number = (count: number) => count.toLocaleString("en-US");
const labels: Record<string, string> = {
  vpip: "VPIP",
  pfr: "PFR",
  rfi: "RFI",
  wtsd: "WTSD",
  wsd: "W$SD",
  wwsf: "WWSF",
  afq: "Postflop aggression frequency",
};
const lens: Record<Finance["dimension"], string> = {
  overall: "All reconciled hands",
  position: "Position",
  pot: "Pot type",
  preflop_action: "Primary preflop action",
  showdown: "Showdown status",
};

function FindingDetails({
  finding,
  open = false,
}: {
  finding: Finding;
  open?: boolean;
}) {
  const report = findingReport(finding);
  return (
    <details open={open} className="min-w-0">
      <summary className="min-h-8 cursor-pointer py-2 text-sm text-primary">
        Evidence and limitations
      </summary>
      <p className="pb-2 text-xs text-muted-foreground">{finding.confidence}</p>
      {!!finding.evidence.length && (
        <div className="overflow-x-auto">
          <table className={tableStyles}>
            <thead>
              <tr>
                <th>Recorded metric</th>
                <th>Observed / eligible</th>
                <th>Selected hands</th>
              </tr>
            </thead>
            <tbody>
              {finding.evidence.map((row, index) => (
                <tr key={index}>
                  <td>
                    {labels[row.metric] ?? evidenceLabel(row.metric)}
                    {row.context ? " · " + evidenceLabel(row.context) : ""}
                    {row.side === "b" ? " · baseline" : ""}
                  </td>
                  <td className="whitespace-nowrap">
                    {row.numerator} / {row.denominator}
                  </td>
                  <td>{number(row.selected)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!!finding.results.length && (
        <div className="overflow-x-auto">
          <table className={tableStyles}>
            <thead>
              <tr>
                <th>Breakdown</th>
                <th>Reconciled</th>
                <th>Actual net</th>
                <th>Net BB</th>
                <th>BB/100</th>
              </tr>
            </thead>
            <tbody>
              {finding.results.map((row) => {
                const bb = row.net_bb === null ? null : fraction(row.net_bb);
                return (
                  <tr key={row.unit + row.dimension + row.context}>
                    <td>
                      {lens[row.dimension]}
                      {row.context ? " · " + evidenceLabel(row.context) : ""}
                    </td>
                    <td>{number(row.covered)}</td>
                    <td className="whitespace-nowrap">
                      {money(row.net, row.unit)}
                    </td>
                    <td>{bb ? decimal(bb) : "—"}</td>
                    <td>
                      {bb && row.bb_hands
                        ? decimal(
                            {
                              numerator: bb.numerator,
                              denominator:
                                bb.denominator * BigInt(row.bb_hands),
                            },
                            2,
                            100n,
                          )
                        : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {Object.keys(finding.context).length > 0 && (
        <p className="py-1 text-xs text-muted-foreground">
          {Object.entries(finding.context)
            .map(([key, value]) => key + " · " + value)
            .join(" | ")}
        </p>
      )}
      {finding.limitations.map((note) => (
        <p className="py-1 text-xs text-muted-foreground" key={note}>
          {note}
        </p>
      ))}
      {finding.study && (
        <p className="py-1 text-xs text-muted-foreground">
          {finding.priority.reason}
        </p>
      )}
      <div className="flex flex-wrap gap-x-3 gap-y-1 pt-2 text-xs">
        {report && (
          <Link href={report} className={reportLink}>
            Open supporting report
          </Link>
        )}
        {finding.support.slice(0, 4).map((support, i) => (
          <Link
            key={support.hand + support.revision + i}
            href={replayUrl(
              {},
              { hand: support.hand, revision: support.revision },
            )}
            className={reportLink}
          >
            {support.sequence === undefined
              ? "Hand " + (i + 1)
              : "Hand " + (i + 1) + " · action " + support.sequence}
          </Link>
        ))}
      </div>
    </details>
  );
}

function FindingCard({ finding }: { finding: Finding }) {
  const actual =
    finding.category === "results" ? finding.results[0] : undefined;
  const delta = actual?.adjustment ? fraction(actual.adjustment) : null;
  const adjusted =
    delta && actual
      ? {
          numerator: BigInt(actual.net) * delta.denominator + delta.numerator,
          denominator: delta.denominator,
        }
      : null;
  return (
    <article
      aria-label={finding.title}
      className="min-w-0 rounded-md border border-border bg-background/35 px-3 py-2.5"
    >
      <h3 className="text-sm font-semibold">{finding.title}</h3>
      {finding.summary && (
        <p className="mt-1 text-sm text-muted-foreground">{finding.summary}</p>
      )}
      {finding.study && <p className="mt-2 text-sm">{finding.study}</p>}
      {actual && adjusted && (
        <p className="mt-2 text-xs text-muted-foreground">
          All-in adjusted {moneyRatio(adjusted, actual.unit)} · adjustment{" "}
          {moneyRatio(delta, actual.unit)} across {actual.adjusted_hands}{" "}
          covered hands
        </p>
      )}
      <FindingDetails finding={finding} />
    </article>
  );
}

async function Content({ scope }: { scope: Scope }) {
  const result = await gameAssessment(scope).then(
    (assessment) => ({ assessment, error: null }),
    (failure: unknown) => ({ assessment: null, error: failure }),
  );
  if (!result.assessment) {
    return (
      <Card className="space-y-2 p-4">
        <h2 className="text-lg font-semibold">Game Assessment</h2>
        <p role="status" className="text-sm text-muted-foreground">
          {result.error instanceof ImportError
            ? result.error.message
            : "The assessment is temporarily unavailable. Open Summary for detailed statistics."}
        </p>
      </Card>
    );
  }
  const { assessment } = result;
  const readiness = assessment.readiness;
  const compare = assessment.findings.find((row) => row.category === "change");
  const moneyFindings = assessment.findings.filter(
    (row) => row.category === "results",
  );
  const extras = assessment.findings.filter(
    (row) =>
      row.category !== "change" &&
      row.category !== "results" &&
      !assessment.priorities.some((priority) => priority.id === row.id),
  );
  const featured = assessment.priorities.length ? undefined : extras.shift();
  return (
    <section aria-labelledby="game-assessment-title" className="space-y-3.5">
      <Card className="space-y-2 border-primary/30 p-4">
        <h2 id="game-assessment-title" className="text-lg font-semibold">
          Game Assessment
        </h2>
        {readiness && (
          <p className="text-xs text-muted-foreground">
            {number(readiness.selected)} observed hands ·{" "}
            {number(readiness.core_ready)} core ready ·{" "}
            {number(readiness.advanced_ready)} advanced ready
          </p>
        )}
        {assessment.status === "empty" && (
          <h3 className="font-medium">No hands in this scope</h3>
        )}
        {assessment.status === "insufficient" && (
          <h3 className="font-medium">Insufficient evidence</h3>
        )}
        <p className="max-w-3xl text-sm">{assessment.executive}</p>
        {!!readiness?.pending && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <strong className="font-medium text-foreground">
              Evidence pending
            </strong>
            <span>
              {number(readiness.pending)} awaiting calculation
              {readiness.failed ? ` · ${number(readiness.failed)} failed` : ""}.
            </span>
            <ContinueEvidence batch={scope.params.batch} />
          </div>
        )}
        {!!readiness?.failed && !readiness.pending && (
          <p className="text-xs text-muted-foreground">
            {number(readiness.failed)} hands have failed calculations.
          </p>
        )}
        {!!readiness?.selective && (
          <p className="text-xs text-muted-foreground">
            {number(readiness.selective)} hands with nonrepresentative
            provenance.
            {scope.current.population === "representative" &&
              " These hands are excluded from frequency calculations."}
          </p>
        )}
        {assessment.status === "empty" && (
          <Link href="/import-data" className={reportLink}>
            Import completed hands
          </Link>
        )}
      </Card>
      {!!assessment.priorities.length && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">What to study</h3>
          <div className="grid gap-2 lg:grid-cols-2 2xl:grid-cols-3">
            {assessment.priorities
              .filter((row) => row.category !== "change")
              .map((finding) => (
                <FindingCard key={finding.id} finding={finding} />
              ))}
            {assessment.priorities.some((row) => row.category === "change") && (
              <a href="#historical-change" className={reportLink}>
                Review the supported change below
              </a>
            )}
          </div>
        </div>
      )}
      {featured && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">What stood out</h3>
          <FindingCard finding={featured} />
        </div>
      )}
      {(compare || assessment.comparison) && (
        <div className="space-y-2" id="historical-change">
          <h3 className="text-sm font-semibold">Compared with your baseline</h3>
          {assessment.comparison && (
            <p className="text-sm text-muted-foreground">
              {assessment.comparison}
            </p>
          )}
          {compare && <FindingCard finding={compare} />}
        </div>
      )}
      {!!moneyFindings.length && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">What drove the result</h3>
          <div className="grid gap-2 xl:grid-cols-2">
            {moneyFindings.map((finding) => (
              <FindingCard key={finding.id} finding={finding} />
            ))}
          </div>
        </div>
      )}
      {!!extras.length && (
        <details className="rounded-md border border-border p-3">
          <summary className="cursor-pointer text-sm font-semibold">
            More observations ({extras.length})
          </summary>
          <div className="mt-2 grid gap-2 xl:grid-cols-2">
            {extras.map((finding) => (
              <FindingCard key={finding.id} finding={finding} />
            ))}
          </div>
        </details>
      )}
    </section>
  );
}

export async function GameAssessmentPage({ query }: { query: Query }) {
  const scope = assessmentScope(query);
  const repo = await statistics();
  const options = await repo.analyticalOptions();
  const preset = scope.baselineParams;
  const comparison = assessmentControls(query);
  return (
    <div className="mx-auto min-w-0 max-w-[1500px] space-y-3.5">
      <AnalyticalHeader
        title="My Statistics"
        description="Review your recorded game and the hands behind each finding."
        action={
          <Link
            className={buttonVariants("outline", "min-h-9")}
            href={analyticalUrl("/", scope.params)}
          >
            Overview
          </Link>
        }
      />
      {scope.params.batch && <p className="sr-only">Showing this import.</p>}
      <ScopeControls
        path={path}
        query={scope.params}
        options={options}
        units={[]}
        sharedOnly
        view={{ tab: "assessment", ...comparison }}
      />
      <nav
        className="flex min-w-0 flex-wrap gap-1.5 border-b border-border pb-2"
        aria-label="Statistics views"
      >
        <Link
          aria-current="page"
          className={tabStyle(true)}
          href={analyticalUrl(path, scope.params, {
            tab: "assessment",
            ...comparison,
          })}
        >
          Game Assessment
        </Link>
        {(
          [
            ["overall", "Summary"],
            ["preflop", "Preflop"],
            ["flop", "Postflop"],
            ["showdown", "Showdown"],
            ["starting", "Starting Hands"],
            ["position", "Position report"],
          ] as const
        ).map(([tab, label]) => (
          <Link
            key={tab}
            className={tabStyle(false)}
            href={analyticalUrl(path, scope.params, { tab, ...comparison })}
          >
            {label}
          </Link>
        ))}
      </nav>
      <details
        className="rounded-md border border-border px-3 py-2"
        open={
          !preset &&
          Boolean(
            comparison.baselineFrom ||
            comparison.baselineTo ||
            comparison.baselineSessions,
          )
            ? true
            : undefined
        }
      >
        <summary className="cursor-pointer text-sm font-medium">
          {preset?.sessions
            ? "Baseline · selected sessions"
            : preset?.from
              ? `Baseline · ${preset.from} to ${preset.to}`
              : "Compare with a historical baseline"}
        </summary>
        {!preset &&
          (comparison.baselineFrom ||
            comparison.baselineTo ||
            comparison.baselineSessions) && (
            <p role="status" className="mt-2 text-sm text-muted-foreground">
              Choose two valid dates or select sessions to apply a baseline.
            </p>
          )}
        <form action={path} className="mt-2 flex flex-wrap items-end gap-3">
          <input type="hidden" name="tab" value="assessment" />
          <input type="hidden" name="scope" value="1" />
          {Object.entries(scope.params).map(([key, value]) => (
            <input key={key} type="hidden" name={key} value={value} />
          ))}
          <label className="grid gap-1 text-xs">
            Baseline start date
            <input
              type="date"
              name="baselineFrom"
              className={inputClass}
              defaultValue={preset?.from}
            />
          </label>
          <label className="grid gap-1 text-xs">
            Baseline end date
            <input
              type="date"
              name="baselineTo"
              className={inputClass}
              defaultValue={preset?.to}
            />
          </label>
          <label className="grid gap-1 text-xs">
            Baseline sessions
            <select
              name="baselineSessions"
              multiple
              size={3}
              className={inputClass}
              defaultValue={preset?.sessions?.split(",") ?? []}
            >
              {options.sessions.map((session) => (
                <option key={session.id} value={session.id}>
                  {(session.started_at ?? session.first_recorded)?.slice(
                    0,
                    10,
                  ) ?? "Undated"}{" "}
                  · {session.label ?? "Session"}
                </option>
              ))}
            </select>
          </label>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">
              Choose both dates or up to ten sessions. Session selections take
              precedence.
            </p>
            <div className="flex gap-2">
              <button
                type="submit"
                className={buttonVariants("outline", "min-h-8")}
              >
                Apply baseline
              </button>
              {preset && (
                <Link
                  className={reportLink}
                  href={analyticalUrl(path, scope.params, {
                    tab: "assessment",
                  })}
                >
                  Clear baseline
                </Link>
              )}
            </div>
          </div>
        </form>
      </details>
      <Suspense
        fallback={
          <p role="status" className="p-3 text-sm text-muted-foreground">
            Building your game assessment…
          </p>
        }
      >
        <Content scope={scope} />
      </Suspense>
    </div>
  );
}
