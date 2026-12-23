import Link from "next/link";
import {
  assessHand,
  reviewPoint,
  type ReviewDecision,
} from "@/application/poker/hand-review/assessment";
import { labels, microMoney } from "@/application/poker/math/report";
import { comparableHands } from "@/application/poker/hand-review/comparable";
import type { Query } from "@/application/poker/statistics/study";
import { Cards, amountText } from "@/components/library/display";
import type { StoredAdjustment } from "@/components/math/replay-math";
import { Card } from "@/components/ui/card";
import { bettingLock } from "@/domain/poker/math/adjustment";
import type { ReplayInput } from "@/domain/poker/replay";
import { decimal } from "@/application/poker/statistics/format";
import type { Fraction } from "@/domain/poker/statistics/model";
import { ReviewChat } from "./chat";
import { SyntheticDemo } from "./synthetic-demo";

const metric = (value: Fraction | null | undefined, percentage = false) =>
  value
    ? decimal(value, 4, percentage ? 100n : 1n) + (percentage ? "%" : "")
    : "Unknown";

export function HandReview({
  lab,
  assumptions,
  input,
  revision,
  query,
  adjustment,
}: {
  lab?: boolean;
  assumptions?: string[];
  input: ReplayInput;
  revision: string;
  query: Query;
  adjustment: StoredAdjustment;
}) {
  const model = assessHand(input);
  const scale = model.unit.kind === "currency" ? model.unit.scale : 0;
  const currency =
    model.unit.kind === "currency" ? model.unit.currency : "chips";
  const format = (value: bigint | null) => amountText(value, scale);
  const lock = bettingLock(input);
  const award =
    adjustment?.status === "ready"
      ? adjustment.awards.find((row) => row.seat === model.hero)
      : null;
  const variance = lab
    ? "Study scenarios do not affect all-in adjusted winnings."
    : award && adjustment
      ? "After the " +
        adjustment.lock_street +
        " betting lock, the retrospective runout adjustment for Hero was " +
        microMoney(award.delta_micro, currency + ":" + scale) +
        ". It measures only known-card variance after that lock."
      : adjustment?.reason
        ? "All-in adjustment unavailable. " +
          (labels[adjustment.reason] ?? adjustment.reason) +
          "."
        : lock.status === "ordinary"
          ? "No qualifying all-in variance evidence for this hand."
          : lock.status === "excluded"
            ? "All-in adjustment unavailable. " +
              (labels[lock.reason] ?? lock.reason) +
              "."
            : "No computed all-in adjustment for this revision. See All-in variance in the analysis reports.";
  return (
    <div className="space-y-4">
      <Card className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">
              {lab ? "Study analysis" : "Historical hand analysis"}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {lab
                ? "Assumed line · Calculations depend on the entered sequence"
                : "Private review · Recorded facts and verified calculations"}
            </p>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <span>{model.position ?? "Unknown position"}</span>
            <Cards cards={model.cards} label="Hero cards" />
          </div>
        </div>
        <p className="text-sm">
          {model.timeline.length
            ? "Recorded through the " + model.timeline.at(-1)?.street + "."
            : "No betting streets could be reconstructed."}{" "}
          {model.net === null
            ? "Reconciled result unavailable."
            : "Recorded net result " +
              format(model.net) +
              " " +
              currency +
              "."}{" "}
          A win or loss alone does not establish decision quality.
        </p>
        {model.hero === null && (
          <p className="text-sm text-muted-foreground">
            Hero identity is missing. Personal decision analysis is unavailable.
          </p>
        )}
        {model.status !== "complete" && (
          <p className="rounded-md border border-border bg-muted p-3 text-sm">
            Partial evidence. Missing actions, stacks or cards can prevent
            reliable decision math. Review the recorded action only where
            reconstruction is uncertain.
          </p>
        )}
        <div className="grid gap-2 lg:grid-cols-3">
          {model.points.map((item) => (
            <a
              href={"#decision-" + item.sequence}
              key={item.sequence}
              className="min-w-0 rounded-lg border border-border bg-background/35 p-3 text-sm hover:border-primary"
            >
              <h3 className="font-semibold capitalize">
                {item.street} · {item.recordedAction} #{item.sequence}
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Selected for its recorded stake or verified price to continue.
              </p>
              <p className="mt-2">{reviewPoint(item)}</p>
            </a>
          ))}
        </div>
        {!model.points.length && (
          <p className="text-sm text-muted-foreground">
            No recorded Hero decision with a known commitment or verified price
            to continue.
          </p>
        )}
      </Card>
      <section aria-labelledby="street-review" className="space-y-2">
        <h2 id="street-review" className="text-lg font-semibold">
          Street-by-street review
        </h2>
        {model.timeline.map((street) => (
          <details
            key={street.street}
            open={street.decisions.some((item) =>
              model.points.some((point) => point.sequence === item.sequence),
            )}
            className="rounded-xl border border-border bg-card p-3 sm:px-4"
          >
            <summary className="min-h-10 cursor-pointer py-2 font-semibold capitalize">
              {street.street}{" "}
              <span className="ml-2 text-xs font-normal text-muted-foreground">
                {street.actions.length} recorded events
              </span>
            </summary>
            <div className="space-y-3 pt-1 text-sm">
              {street.boards.map((run) => (
                <div
                  key={run.runout}
                  className="flex flex-wrap items-center gap-2"
                >
                  <span>
                    {run.runout === 0 ? "Board" : "Run " + (run.runout + 1)}
                  </span>
                  <Cards cards={run.cards} label="Board cards" />
                </div>
              ))}
              {street.opening && (
                <p className="text-muted-foreground">
                  Street opening pot {format(street.opening.pot)}
                  {street.opening.opponents.map(
                    (row) => " · Seat " + row.seat + " SPR " + metric(row.spr),
                  )}
                </p>
              )}
              <ol className="space-y-1 rounded-md border border-border p-3">
                {street.actions.map((action) => (
                  <li className="flex flex-wrap gap-x-2" key={action.sequence}>
                    <span className="text-muted-foreground">
                      #{action.sequence}
                    </span>
                    {action.seat !== null && (
                      <span>
                        {action.seat === model.hero
                          ? "Hero"
                          : "Seat " + action.seat}
                      </span>
                    )}
                    <span className="capitalize">{action.label}</span>
                    {action.raiseTo !== null && (
                      <span>to {format(action.raiseTo)}</span>
                    )}
                    {action.contribution !== null &&
                      action.contribution > 0n && (
                        <span className="text-muted-foreground">
                          ({format(action.contribution)} added)
                        </span>
                      )}
                  </li>
                ))}
              </ol>
              {street.decisions.map((item) => (
                <Decision
                  key={item.sequence}
                  decision={item}
                  scale={scale}
                  selected={model.points.some(
                    (point) => point.sequence === item.sequence,
                  )}
                />
              ))}
            </div>
          </details>
        ))}
      </section>
      <Card className="space-y-2 p-4 text-sm">
        <h2 className="font-semibold">All-in variance and study takeaway</h2>
        <p>{variance}</p>
        <p className="text-muted-foreground">
          {model.points.length
            ? "Revisit the highest-commitment spot with the cards visible at the time. Compare how the call changes under two explicit range assumptions before looking at the result."
            : "Start by verifying the action and stack history. Hold off on judging the line when the decision state is missing."}
        </p>
      </Card>
      <ReviewChat
        assumptions={assumptions}
        key={revision}
        assessment={model}
        similar={lab ? null : comparableHands(query, model)}
        variance={variance}
      />
      <SyntheticDemo />
      <Link
        href="/calculators"
        className="inline-flex min-h-11 items-center text-sm text-primary underline"
      >
        Open study calculators
      </Link>
    </div>
  );
}

function Decision({
  decision,
  scale,
  selected,
}: {
  decision: ReviewDecision;
  scale: number;
  selected: boolean;
}) {
  const odds = decision.evidence === "verified" ? decision.potOdds : null;
  return (
    <article
      id={"decision-" + decision.sequence}
      className="scroll-mt-20 rounded-md border border-border p-3"
    >
      <h3 className="font-semibold capitalize">
        Hero {decision.recordedAction} #{decision.sequence}
      </h3>
      <p className="mt-1 text-muted-foreground">
        {decision.strength ??
          (decision.street === "preflop"
            ? "Preflop holding shown above"
            : "Made hand strength unavailable")}
        {" · "}
        Pot {amountText(decision.totalPot, scale)} · Hero stack{" "}
        {amountText(decision.stack, scale)} before action
      </p>
      {odds && odds.call > 0n && (
        <p className="mt-1">
          Verified pot odds {metric(odds.odds)} to 1 · Call{" "}
          {amountText(odds.call, scale)} · Required equity{" "}
          {metric(odds.required, true)}
          {decision.joinedLayers ? " · Multiple eligibility layers" : ""}
        </p>
      )}
      {decision.effective
        .filter((row) => row.stack !== null)
        .map((row) => (
          <p key={row.seat} className="text-muted-foreground">
            Seat {row.seat} · Effective stack {amountText(row.stack, scale)} ·
            Decision SPR {metric(row.spr)}
          </p>
        ))}
      {decision.evidence !== "verified" && (
        <p className="mt-1 text-muted-foreground">
          Verified call price unavailable for this decision.
        </p>
      )}
      {selected && (
        <p className="mt-2">
          <span className="font-medium">Conditional study. </span>
          {reviewPoint(decision)}
        </p>
      )}
    </article>
  );
}
