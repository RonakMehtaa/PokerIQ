import { buildManual } from "./builder";
import { streets, type BuilderDraft } from "./model";
import type { ReplayInput } from "@/domain/poker/replay";

export function studyInput(
  draft: BuilderDraft,
  checkpoint: string,
): ReplayInput {
  const entire = checkpoint === "all";
  const decision = checkpoint.startsWith("#")
    ? Number(checkpoint.slice(1))
    : null;
  const street =
    decision === null ? checkpoint : draft.actions[decision]?.street;
  const stage = streets.findIndex((s) => s === street);
  if (!entire && (stage < 0 || stage > 3))
    throw new Error("Invalid checkpoint");
  const truncate = (cards: BuilderDraft["board"]) =>
    cards.slice(0, stage === 0 ? 0 : stage + 2);
  // Rebuild only the prefix. Later evidence cannot invalidate or inform it.
  const scenario = entire
    ? draft
    : {
        ...draft,
        complete: false,
        pots: [],
        board: truncate(draft.board),
        runouts: draft.runouts
          ?.map(truncate)
          .filter((row) => row.some(Boolean)),
        seats: draft.seats.map((s) => ({
          ...s,
          end: "",
          cards: s.index === draft.hero ? s.cards : [],
        })),
        actions: draft.actions.filter(
          (a, i) =>
            streets.findIndex((s) => s === a.street) < stage ||
            (a.street === street && (decision === null || i <= decision)),
        ),
      };
  const { hand, ledger } = buildManual(
    scenario,
    { id: "study", namespace: "hand-lab", nativeId: null },
    "study",
  );
  const issue = ledger.issues.find((i) => i.severity === "error");
  if (issue) throw new Error(issue.message);
  // A study line can specify every action so far without asserting settlement.
  return { hand, studyPrefix: true, uncertainFrom: hand.events.length };
}
