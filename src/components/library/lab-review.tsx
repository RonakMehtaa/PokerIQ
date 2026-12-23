"use client";
import { HandReview } from "@/components/hand-review/review";
import { ReplayWorkspace } from "@/components/replay/workspace";
import { EquityCalculator } from "@/components/equity/calculator";
import { HistoricalStudyTools } from "@/components/math/study-tools";
import type { reviewStudy } from "@/app/(workspace)/hand-lab/review";
export function LabReview({
  input,
  names,
  study,
  assumptions,
}: NonNullable<Awaited<ReturnType<typeof reviewStudy>>["view"]>) {
  return (
    <div className="space-y-4">
      {!!assumptions.length && (
        <section className="rounded-lg border border-border p-3 text-sm">
          <strong>Assumptions at this checkpoint</strong>
          <ul className="list-disc pl-5">
            {assumptions.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
          <p>
            Pot and stacks are calculated for this reconstruction. Inferred
            actions and positions can change ranges. Assigned suits can change
            flush draws. Equity and EV are conditional estimates for this
            scenario.
          </p>
        </section>
      )}
      <ReplayWorkspace
        lab
        input={input}
        names={names}
        anchor={input.hand.events.at(-1)?.sequence ?? null}
        adjustment={null}
        revision="study"
        current="study"
        body=""
        tags={[]}
        notes={[]}
        reviewed={false}
        revisionLinks={[]}
      />
      <HandReview
        lab
        assumptions={assumptions}
        input={input}
        revision="study"
        query={{}}
        adjustment={null}
      />
      <details>
        <summary className="cursor-pointer py-3 font-semibold">
          Study equity, ranges and conditional EV
        </summary>
        <EquityCalculator study={study} />
        <HistoricalStudyTools />
      </details>
    </div>
  );
}
