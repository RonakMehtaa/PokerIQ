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
}: NonNullable<Awaited<ReturnType<typeof reviewStudy>>["view"]>) {
  return (
    <div className="space-y-4">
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
