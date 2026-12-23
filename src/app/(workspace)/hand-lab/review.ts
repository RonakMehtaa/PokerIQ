"use server";
import { studyAssumptions } from "@/application/poker/library/natural";
import { library } from "@/application/poker/library/http";
import type { BuilderDraft } from "@/application/poker/library/model";
import { studyInput } from "@/application/poker/library/lab";

import { historicalCards } from "@/application/poker/equity/history";

import { ImportError } from "@/application/poker/imports/model";

export async function reviewStudy(
  account: string,
  draft: BuilderDraft,
  checkpoint: string,
  confirmed: boolean,
) {
  const { owner, db } = await library();
  if (owner !== account || confirmed !== true)
    return { error: "Confirm off-table study in your own workspace." };
  const { data, error } = await db
    .from("sessions")
    .select("id")
    .eq("namespace", "live-logger")
    .is("ended_at", null)
    .limit(1);
  if (error || data.length)
    return {
      error:
        "Review requires an inactive live logger. End live play before studying.",
    };
  try {
    const input = studyInput(draft, checkpoint);
    const names = Object.fromEntries(
      input.hand.seats.map((s) => [
        s.index,
        s.index === input.hand.heroSeat ? "Hero" : "Seat " + s.index,
      ]),
    );
    const step = Math.max(
      0,
      input.hand.events.length - (checkpoint.startsWith("#") ? 1 : 0),
    );
    const study = historicalCards(input, step, checkpoint === "all", 0, names);
    const assumptions = studyAssumptions(draft, checkpoint);
    study.notice = assumptions.length
      ? "Equity and EV depend on the assumptions shown for this checkpoint. Assigned suits can change flush draws."
      : "Study assumptions at this checkpoint. Adjust pockets or ranges before calculating.";
    study.players.forEach((p) => {
      const seat = draft.seats.find((s) => names[s.index] === p.label);
      if (seat && seat.index !== draft.hero && seat.range) {
        p.range = seat.range;
        p.cards = [null, null];
      }
    });
    return { view: { input, names, study, assumptions } };
  } catch (e) {
    return {
      error:
        e instanceof ImportError ||
        (e instanceof Error && e.constructor === Error)
          ? e.message
          : "Check the scenario and action amounts.",
    };
  }
}
