import Link from "next/link";
import {
  analyticalScope,
  analyticalUrl,
} from "@/application/poker/analytics/scope";
import { diagnosticStudy } from "@/application/poker/diagnostics/http";
import {
  defaultDiagnostic,
  diagnosticUrl,
  type StudyReview,
} from "@/application/poker/diagnostics/model";
import {
  isTopic,
  opportunities,
  savedTopic,
  studyPath,
  topicConfig,
  topicUrl,
  topics,
  type Opportunity,
} from "@/application/poker/diagnostics/opportunities";
import { statistics } from "@/application/poker/statistics/http";
import {
  countLabel,
  frequencyLabel,
  netBigBlinds,
} from "@/application/poker/statistics/presentation";
import { decimal, formatMetric } from "@/application/poker/statistics/format";
import {
  definitionFor,
  pageNumber,
  type Query,
} from "@/application/poker/statistics/study";
import { statisticsDefinitions } from "@/domain/poker/statistics/aggregate";
import { historicalQueue } from "@/data/supabase/historical-study";
import { SupabaseHandRepository } from "@/data/supabase/hand-repository";
import { ScopeControls, AnalyticalHeader } from "@/components/analytics/scope";
import { ContinueEvidence } from "@/components/analytics/readiness";
import {
  FrequencyBar,
  ReportPanel,
  reportLink,
} from "@/components/statistics/report";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { OpportunityHands } from "./opportunity-hands";
import { OpportunityAction, TopicNotes } from "./opportunity-actions";
import { OpenSavedTopics } from "./saved-topics";

const action = buttonVariants("outline", "min-h-8");

function MetricSummary({ finding }: { finding: Opportunity }) {
  const { result, key } = finding;
  return (
    <div className="min-w-0 space-y-1">
      {key === "large" ? (
        <p className="font-medium tabular-nums">
          {formatMetric(result)} reconciled net
        </p>
      ) : (
        <FrequencyBar value={result} />
      )}
      <p className="text-xs text-muted-foreground">
        {key === "large"
          ? countLabel(result.qualified) + " reconciled hands"
          : frequencyLabel(result) + " taken / eligible"}
        {!finding.complete
          ? " · Provisional"
          : result.denominator < 20n
            ? " · Small sample"
            : ""}
      </p>
    </div>
  );
}

function StudyCard({ finding, query }: { finding: Opportunity; query: Query }) {
  const spec = topics[finding.key];
  return (
    <Card className="grid min-w-0 gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(9rem,13rem)_auto] sm:items-center">
      <div>
        <p className="text-xs font-medium text-muted-foreground">
          {spec.category} · Review opportunity
        </p>
        <h3 className="text-base font-semibold leading-snug">{spec.title}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{spec.question}</p>
      </div>
      <MetricSummary finding={finding} />
      <Link
        className={action + " justify-self-start"}
        prefetch={false}
        href={
          topicUrl(query, finding.key, { hands: "1" }) + "#supporting-hands"
        }
      >
        Review hands<span className="sr-only"> · {spec.title}</span>
      </Link>
    </Card>
  );
}

export async function OpportunitiesPage({ query }: { query: Query }) {
  const { db, repository } = await diagnosticStudy();
  const stats = await statistics();
  const selected = isTopic(query.finding) ? query.finding : undefined;
  const scope = analyticalScope({ ...query, player: undefined });
  const filters = scope.filters;
  const stealPosition = filters.stealPosition;
  delete filters.stealPosition;
  const page = pageNumber(query.studyPage);
  const [core, advanced, options, study, sb, queue, steal] = await Promise.all([
    stats.report(filters),
    stats.report(filters, true),
    stats.analyticalOptions(),
    repository.list(),
    !filters.position || filters.position === "SB"
      ? stats.report({ ...filters, position: "SB" }, true)
      : null,
    selected
      ? historicalQueue(
          db,
          query,
          selected,
          (page - 1) * 12,
          query.hands === "1" ? 12 : 0,
        )
      : null,
    stealPosition && (selected === "sb" || selected === "bb")
      ? stats.report({ ...filters, stealPosition }, true)
      : null,
  ]);
  const units = core.sample.units.map((row) => row.unit);
  const unit = scope.params.unit ?? (units.length === 1 ? units[0] : undefined);
  const pending = BigInt(core.sample.pending) + BigInt(advanced.sample.pending);
  const failed = BigInt(core.sample.failed) + BigInt(advanced.sample.failed);
  const summary = [
    ...core.results,
    ...advanced.results.map((result) =>
      steal && selected && result.metric === topics[selected].metric
        ? (steal.results.find((metric) => metric.metric === result.metric) ??
          result)
        : result,
    ),
  ];
  const findings = opportunities(summary, unit).filter(
    (item) => item.key !== "complete",
  );
  const completions = opportunities(sb?.results ?? [], unit).find(
    (finding) => finding.key === "complete",
  );
  if (completions) findings.push(completions);
  const readiness =
    BigInt(core.sample.selected) -
    BigInt(core.sample.pending) -
    BigInt(core.sample.failed);
  const advancedReady =
    BigInt(advanced.sample.selected) -
    BigInt(advanced.sample.pending) -
    BigInt(advanced.sample.failed);
  const graphs = await new SupabaseHandRepository(db).graphs(
    queue?.rows.map((row) => row.revision_id) ?? [],
  );
  const match = selected ? topicConfig(query, selected) : null;
  const matchingReview = match
    ? study.reviews.find((review) => {
        const config = savedTopic(review.configuration);
        return config && JSON.stringify(config) === JSON.stringify(match);
      })
    : undefined;
  const baseline =
    queue &&
    selected &&
    (query.bucket || query.studySort || query.studyReview || query.studyOpener)
      ? await historicalQueue(db, scope.params, selected, 0, 0)
      : queue;
  const saved = study.reviews.flatMap((review) => {
    const config = savedTopic(review.configuration);
    return config ? [{ review, config }] : [];
  });
  const older = study.reviews.filter(
    (review) => !savedTopic(review.configuration),
  );
  const focused = selected
    ? findings.find(({ key }) => key === selected)
    : undefined;
  const firstByCategory = new Map<string, Opportunity>();
  for (const finding of findings) {
    const category = topics[finding.key].category;
    if (!firstByCategory.has(category)) firstByCategory.set(category, finding);
  }
  const primary = [...firstByCategory.values()];
  const rest = findings.filter((finding) => !primary.includes(finding));
  const analytics = (
    tab: string,
    extra: Record<string, string | undefined> = {},
  ) => analyticalUrl("/statistics", scope.params, { tab, ...extra });
  const evidence = selected
    ? summary.find(
        (result) =>
          result.metric === topics[selected].metric &&
          (result.unit === null || result.unit === unit),
      )
    : undefined;
  const title = selected ? topics[selected].title : undefined;
  const attachmentCount = (review: StudyReview) =>
    study.attachments.filter((a) => a.collection_id === review.collection_id)
      .length;
  const filteredHref = (extra: Record<string, string | undefined>) =>
    topicUrl(scope.params, selected, {
      hands: query.hands === "1" ? "1" : undefined,
      ...extra,
    });
  return (
    <div className="mx-auto max-w-[1450px] min-w-0 space-y-3.5">
      <AnalyticalHeader
        title="Leak Analysis"
        description="Find a historical decision to review and jump straight to the hands behind it."
        action={
          <Link className={action} href={studyPath + "?view=diagnostics"}>
            Compare historical samples
          </Link>
        }
      />
      <ScopeControls
        path={studyPath}
        query={scope.params}
        options={options}
        units={units}
        view={{
          finding: selected,
          hands: query.hands === "1" ? "1" : undefined,
        }}
        allowStealPosition={selected === "sb" || selected === "bb"}
      />
      <section
        aria-label="Study readiness"
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5 text-sm"
      >
        <div>
          <strong>
            {countLabel(core.sample.recorded)} observed{" "}
            {core.sample.recorded === "1" ? "hand" : "hands"}
          </strong>
          <span className="text-muted-foreground">
            {" "}
            · {countLabel(readiness)} core ready · {countLabel(advancedReady)}{" "}
            advanced ready
          </span>
          {(pending > 0n || failed > 0n) && (
            <p className="text-xs text-muted-foreground">
              Evidence is provisional. {countLabel(core.sample.pending)}{" "}
              awaiting core and {countLabel(advanced.sample.pending)} awaiting
              advanced calculation
              {failed > 0n
                ? ` · ${countLabel(failed)} failed version runs`
                : ""}
              .
            </p>
          )}
        </div>
        {(pending > 0n || failed > 0n) && (
          <ContinueEvidence batch={scope.params.batch} />
        )}
      </section>
      {selected && title ? (
        <>
          <Link
            className={reportLink + " text-sm"}
            href={topicUrl(scope.params)}
          >
            All study opportunities
          </Link>
          <ReportPanel
            title={title}
            action={
              matchingReview ? (
                <span className="text-xs text-muted-foreground">
                  Saved topic
                </span>
              ) : (
                <OpportunityAction config={match!} />
              )
            }
          >
            <div className="space-y-3 px-3.5 pb-3.5">
              <p className="text-sm">{topics[selected].why}</p>
              <p className="text-sm">
                <strong>What to examine</strong> · {topics[selected].question}
              </p>
              {focused && (
                <div className="max-w-md">
                  <p className="pb-1 text-xs font-medium text-muted-foreground">
                    Observed tendency
                  </p>
                  <MetricSummary finding={focused} />
                </div>
              )}
              {!focused && (
                <p className="text-sm text-muted-foreground">
                  Rate evidence is unavailable in this scope or the financial
                  unit needs to be selected.
                </p>
              )}
              {[
                "selection",
                "cold",
                "sb",
                "bb",
                "complete",
                "reraise",
                "four",
                "facing",
              ].includes(selected) && (
                <div className="flex flex-wrap gap-3 text-sm">
                  <Link className={reportLink} href={analytics("position")}>
                    Compare positions and results
                  </Link>
                  <Link
                    className={reportLink}
                    href={analytics("starting", { matrix: "rfi" })}
                  >
                    Explore starting-hand classes
                  </Link>
                  <Link className={reportLink} href={analytics("preflop")}>
                    See opening, calling and reraising rates
                  </Link>
                </div>
              )}
              {selected === "flop" ||
              selected === "turn" ||
              selected === "later" ||
              selected === "raise" ||
              selected === "response" ? (
                <div className="flex flex-wrap gap-3 text-sm">
                  <Link
                    className={reportLink}
                    href={analytics(
                      selected === "later"
                        ? "river"
                        : selected === "turn"
                          ? "turn"
                          : "flop",
                    )}
                  >
                    Compare positions, player counts and pot types
                  </Link>
                  {(
                    [
                      ["relative", "ip", "In position"],
                      ["relative", "oop", "Out of position"],
                      ["flopCohort", "heads_up", "Heads-up"],
                      ["flopCohort", "multiway", "Multiway"],
                      ["pot", "single_raised", "Single-raised"],
                      ["pot", "three_bet", "Three-bet pot"],
                    ] as const
                  ).map(([key, value, label]) => (
                    <Link
                      key={value}
                      className={reportLink}
                      href={filteredHref({
                        [key]: scope.params[key] === value ? undefined : value,
                      })}
                    >
                      {label}
                      {scope.params[key] === value ? " ✓" : ""}
                    </Link>
                  ))}
                </div>
              ) : null}
              {selected === "showdown" && (
                <div className="flex flex-wrap gap-4 text-sm">
                  {(["wtsd", "wsd", "wwsf"] as const).map((key) => {
                    const result = summary.find(
                      (value) => value.metric === key,
                    );
                    return (
                      <Link
                        className={reportLink}
                        href={analytics("showdown", { metric: key })}
                        key={key}
                      >
                        {statisticsDefinitions[key].title} ·{" "}
                        {result ? formatMetric(result) : "Unavailable"}
                      </Link>
                    );
                  })}
                  <Link className={reportLink} href={analytics("showdown")}>
                    Showdown and non-showdown net
                  </Link>
                </div>
              )}
              {selected === "large" && unit && (
                <div className="flex flex-wrap gap-4 text-sm">
                  <span>
                    Net big blinds ·{" "}
                    {decimal(
                      netBigBlinds(
                        summary.find(
                          (r) => r.metric === "bb100" && r.unit === unit,
                        ),
                      ) ?? null,
                    )}
                  </span>
                  <Link
                    className={reportLink}
                    href={analyticalUrl("/reports/variance", scope.params)}
                  >
                    Open all-in adjustment coverage
                  </Link>
                </div>
              )}
              {!query.hands && (
                <Link
                  className={action}
                  href={filteredHref({ hands: "1" }) + "#supporting-hands"}
                >
                  Review hands
                </Link>
              )}
              {matchingReview && baseline && (
                <>
                  <p className="text-sm text-muted-foreground">
                    {baseline.reviewed.toLocaleString()} reviewed ·{" "}
                    {(baseline.total - baseline.reviewed).toLocaleString()}{" "}
                    remaining
                  </p>
                  {matchingReview.basis_fingerprint !==
                    baseline.fingerprint && (
                    <p className="rounded-md border border-border bg-muted/50 p-2 text-sm">
                      Evidence changed since this topic was saved. The current
                      hands are shown with your existing notes.
                    </p>
                  )}
                  <TopicNotes review={matchingReview} />
                  {matchingReview.collection_id && (
                    <details className="text-sm">
                      <summary className="cursor-pointer">
                        Saved hands · {attachmentCount(matchingReview)}
                      </summary>
                      <ul className="mt-2 space-y-1">
                        {study.attachments
                          .filter(
                            (a) =>
                              a.collection_id === matchingReview.collection_id,
                          )
                          .map((a) => (
                            <li key={a.id}>
                              <Link
                                className={reportLink}
                                href={"/hand-replayer?hand=" + a.hand_id}
                              >
                                Replay saved hand{" "}
                                {a.native ?? a.hand_id.slice(0, 8)}
                              </Link>
                            </li>
                          ))}
                      </ul>
                    </details>
                  )}
                </>
              )}
              {evidence && (
                <details className="text-xs text-muted-foreground">
                  <summary className="cursor-pointer">
                    Metric definition and coverage
                  </summary>
                  <p>
                    {definitionFor(
                      evidence.metric,
                      statisticsDefinitions[evidence.metric].title,
                    )}
                  </p>
                  <p>
                    {evidence.version} · {countLabel(evidence.qualified)}{" "}
                    qualified hands
                  </p>
                </details>
              )}
            </div>
          </ReportPanel>
          {query.hands === "1" && queue && (
            <OpportunityHands
              query={query}
              finding={selected}
              queue={queue}
              graphs={graphs}
              study={study}
              review={matchingReview}
              page={page}
            />
          )}
        </>
      ) : (
        <>
          <section
            aria-label="Prioritized study opportunities"
            className="space-y-2"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold">Study opportunities</h2>
              <a className={reportLink + " text-sm"} href="#study-queue">
                Saved study queue
              </a>
            </div>
            {primary.length ? (
              primary.map((finding) => (
                <StudyCard
                  key={finding.key}
                  finding={finding}
                  query={scope.params}
                />
              ))
            ) : (
              <Card className="space-y-2 p-4">
                <h3 className="font-semibold">
                  {pending
                    ? "Study evidence is being prepared"
                    : "No study opportunities in this scope"}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {pending
                    ? "Continue calculations to see recorded decisions."
                    : "Choose another scope or import completed hands to start reviewing."}
                </p>
                <Link className={reportLink + " text-sm"} href="/import-data">
                  Open Import Data
                </Link>
              </Card>
            )}
            {rest.length > 0 && (
              <details className="space-y-2 rounded-lg border border-border p-3">
                <summary className="cursor-pointer text-sm font-medium">
                  More study opportunities
                </summary>
                {rest.map((finding) => (
                  <StudyCard
                    key={finding.key}
                    finding={finding}
                    query={scope.params}
                  />
                ))}
              </details>
            )}
            {units.length > 1 && !unit && (
              <p className="text-xs text-muted-foreground">
                Select a financial unit in Scope to see large-pot results.
              </p>
            )}
          </section>
        </>
      )}
      <OpenSavedTopics saved={saved} older={older} />
      <details className="space-y-2 rounded-lg border border-border bg-card p-3 text-sm">
        <summary className="cursor-pointer font-medium">
          Methodology and evidence details
        </summary>
        <p>
          Review opportunities describe observed decisions. Completed evidence
          ranks first, then the number of eligible decisions within each
          category. A small sample can still supply hands to review. Large
          financial results describe the ledger impact.
        </p>
        <p>
          Supported historical differences use comparable samples, session
          support, uncertainty and overlap checks. A benchmark-supported
          strategic concern would require independent validation for the exact
          decision context. PokerIQ currently has no validated strategic
          benchmark.
        </p>
        <p>
          Showdown opportunities depend on seeing the flop and knowing the
          outcome. Additional hands can leave the denominator unchanged while
          calculations are pending or when they never reached the relevant
          street.
        </p>
        <Link className={reportLink} href={diagnosticUrl(defaultDiagnostic())}>
          Open historical comparisons and technical diagnostics
        </Link>
      </details>
    </div>
  );
}
