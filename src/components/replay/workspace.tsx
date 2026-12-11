"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  buildReplay,
  replayAction,
  type ReplayInput,
} from "@/domain/poker/replay";
import { amountText } from "@/components/library/display";
import { buttonVariants } from "@/components/ui/button";
import { ReplayTable, SeatEvidence } from "./table";
import {
  ReplayMath,
  type StoredAdjustment,
} from "@/components/math/replay-math";
import { StudyPanel, type StudyNote } from "./study";
const streets = ["preflop", "flop", "turn", "river", "showdown"] as const;
const control = buttonVariants(
  "outline",
  "min-h-11 min-w-11 aria-disabled:opacity-50",
);
type Props = {
  input: ReplayInput;
  adjustment: StoredAdjustment;
  anchor: number | null;
  names: Record<number, string>;
  revision: string;
  current: string;
  body: string;
  tags: string[];
  notes: StudyNote[];
  reviewed: boolean;
  next?: string;
  advanceSame?: boolean;
  revisionLinks: { id: string; label: string; href: string }[];
};
export function ReplayWorkspace({
  input,
  adjustment,
  anchor,
  names,
  ...study
}: Props) {
  const replay = useMemo(() => buildReplay(input), [input]);
  const [step, setStep] = useState(() =>
    anchor === null
      ? 0
      : (replay.steps.find((step) => step.event.sequence === anchor)?.index ??
        0),
  );
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [full, setFull] = useState(false);
  const [four, setFour] = useState(false);
  useEffect(() => {
    const saved = window.localStorage.getItem("pokeriq-four-color");
    if (saved === "1") setTimeout(() => setFour(true), 0);
  }, []);
  useEffect(() => {
    if (!playing || step >= replay.end) return;
    const timer = window.setTimeout(() => {
      const next = step + 1;
      setStep(next);
      if (next >= replay.end) setPlaying(false);
    }, 900 / speed);
    return () => window.clearTimeout(timer);
  }, [playing, step, speed, replay.end]);
  function seek(index: number) {
    setPlaying(false);
    setStep(Math.max(0, Math.min(replay.end, index)));
  }
  const state = useMemo(() => replay.at(step, full), [replay, step, full]);
  const scale = input.hand.unit.kind === "currency" ? input.hand.unit.scale : 0;
  const amount = (n: bigint | null) => amountText(n, scale);
  const positions = useMemo(
    () => new Map(replay.at(0).seats.map((s) => [s.index, s.position])),
    [replay],
  );
  const phases = [...streets, "settlement"] as const;
  return (
    <div
      className="min-w-0 space-y-3"
      onKeyDown={(e) => {
        if (
          e.altKey ||
          e.ctrlKey ||
          e.metaKey ||
          e.shiftKey ||
          (e.target instanceof HTMLElement &&
            (e.target.isContentEditable ||
              e.target.closest(
                "input,textarea,select,button,a,summary,[role=slider]",
              )))
        )
          return;
        const target =
          e.key === "ArrowLeft"
            ? step - 1
            : e.key === "ArrowRight"
              ? step + 1
              : e.key === "Home"
                ? 0
                : e.key === "End"
                  ? replay.end
                  : null;
        if (target !== null) {
          e.preventDefault();
          seek(target);
        }
        if (e.key === " " && step < replay.end) {
          e.preventDefault();
          setPlaying(!playing);
        }
      }}
      tabIndex={0}
      aria-label="Hand playback workspace"
    >
      <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.46fr)]">
        <div className="min-w-0 space-y-3">
          <ReplayTable
            hand={input.hand}
            state={state}
            four={four}
            names={names}
          />
          <div className="space-y-2 rounded-xl border border-border bg-card p-3">
            <div
              className="flex flex-wrap gap-1.5"
              aria-label="Playback controls"
            >
              <button
                type="button"
                className={control}
                disabled={step === 0}
                onClick={() => seek(0)}
              >
                Beginning
              </button>
              <button
                type="button"
                className={control}
                disabled={step === 0}
                onClick={() => seek(step - 1)}
              >
                Previous action
              </button>
              <button
                type="button"
                className={buttonVariants("default", "min-h-11 min-w-16")}
                disabled={step === replay.end}
                onClick={() => setPlaying(!playing)}
              >
                {playing ? "Pause" : "Play"}
              </button>
              <button
                type="button"
                className={control}
                disabled={step === replay.end}
                onClick={() => seek(step + 1)}
              >
                Next action
              </button>
              <button
                type="button"
                className={control}
                disabled={step === replay.end}
                onClick={() => seek(replay.end)}
              >
                End
              </button>
              <label className="flex items-center gap-1 text-xs">
                Speed
                <select
                  className="min-h-11 rounded border border-border bg-background px-1.5"
                  value={speed}
                  onChange={(e) => setSpeed(Number(e.target.value))}
                >
                  {[0.5, 1, 2, 4].map((value) => (
                    <option key={value} value={value}>
                      {value}×
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="grid gap-1 text-xs font-medium">
              Replay timeline
              <input
                className="h-11 w-full accent-primary"
                type="range"
                min={0}
                max={replay.end}
                value={step}
                onChange={(e) => seek(Number(e.target.value))}
              />
            </label>
            <p className="text-xs text-muted-foreground" role="status">
              {step === 0
                ? "Beginning"
                : state.finished
                  ? "Final state"
                  : "Action " + step + " of " + replay.steps.length}{" "}
              · {state.street}
            </p>
            <div className="flex flex-wrap gap-1.5" aria-label="Jump to street">
              {streets.map((street) => (
                <button
                  key={street}
                  type="button"
                  className={control + " capitalize"}
                  disabled={replay.jumps[street] === undefined}
                  onClick={() => seek(replay.jumps[street]!)}
                >
                  {street}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              <label className="flex items-center gap-1">
                Card visibility
                <select
                  className="min-h-11 rounded border border-border bg-background px-2"
                  value={full ? "full" : "recorded"}
                  onChange={(e) => setFull(e.target.value === "full")}
                >
                  <option value="recorded">Recorded perspective</option>
                  <option value="full">Full recorded information</option>
                </select>
              </label>
              <label className="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  checked={four}
                  onChange={(e) => {
                    setFour(e.target.checked);
                    window.localStorage.setItem(
                      "pokeriq-four-color",
                      e.target.checked ? "1" : "0",
                    );
                  }}
                />
                Four-color deck
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              {state.boards
                .filter(
                  (board) =>
                    board.runout === 0 ||
                    board.cards.some((card) => card.state !== "hidden"),
                )
                .map((board) => (
                  <Link
                    key={board.runout}
                    prefetch={false}
                    className={control}
                    href={
                      "/calculators?" +
                      new URLSearchParams({
                        hand: input.hand.id,
                        revision: study.revision,
                        step: String(step),
                        visibility: full ? "full" : "recorded",
                        runout: String(board.runout),
                      })
                    }
                  >
                    {board.runout === 0
                      ? "Open equity calculator"
                      : `Calculate equity · Runout ${board.runout}`}
                  </Link>
                ))}
            </div>
            {full && (
              <p className="text-xs text-muted-foreground">
                This post-session view includes recorded cards that were
                unavailable during the original decision.
              </p>
            )}
            {state.pot === null && (
              <p className="text-xs text-muted-foreground">
                Partial evidence. The recorded sequence does not establish an
                exact pot or running stacks at this point.
              </p>
            )}
          </div>
          {state.settled && (
            <section
              className="space-y-2 rounded-xl border border-border bg-card p-3"
              aria-label="Final settlement"
            >
              <h2 className="font-semibold">Final settlement</h2>
              <p className="text-sm">
                Reconciled hero result {amount(state.settled.net)}
                {state.settled.reported !== null && (
                  <> · Reported result {amount(state.settled.reported)}</>
                )}
              </p>
              {!state.settled.reconciled && (
                <p className="text-xs text-muted-foreground">
                  The available evidence does not fully reconcile settlement.
                </p>
              )}
              {(state.settled.rake !== null || state.settled.fees !== null) && (
                <p className="text-sm">
                  Recorded rake {amount(state.settled.rake)} · Fees{" "}
                  {amount(state.settled.fees)}
                </p>
              )}
              {state.settled.pots.map((pot, i) => (
                <div
                  className="border-t border-border pt-2 text-sm"
                  key={pot.index}
                >
                  <p className="font-medium">
                    {i === 0 ? "Main pot" : "Side pot " + i} · Gross{" "}
                    {amount(pot.gross)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Rake {amount(pot.rake)} · Fees {amount(pot.fees)} · Eligible{" "}
                    {pot.eligibleSeats
                      ?.map((s) => names[s] ?? "Seat " + s)
                      .join(", ") ?? "Unknown"}
                  </p>
                  {pot.awards.map((a, j) => (
                    <p key={j}>
                      {names[a.seat] ?? "Seat " + a.seat} awarded{" "}
                      {amount(a.amount)}
                      {a.runout > 0 ? " on board " + a.runout : ""}
                    </p>
                  ))}
                </div>
              ))}
              {state.settled.unallocatedAwards.map((a, i) => (
                <p key={i} className="text-sm">
                  {names[a.seat] ?? "Seat " + a.seat} awarded {amount(a.amount)}{" "}
                  · Pot allocation unavailable
                </p>
              ))}
              {replay.issues.length > 0 && (
                <details className="text-xs text-muted-foreground">
                  <summary className="cursor-pointer">
                    Replay diagnostics
                  </summary>
                  <ul>
                    {replay.issues.map((issue, i) => (
                      <li key={i}>{issue.message}</li>
                    ))}
                  </ul>
                </details>
              )}
            </section>
          )}
          <SeatEvidence hand={input.hand} state={state} names={names} />
        </div>
        <details
          open
          className="min-w-0 rounded-xl border border-border bg-card p-3"
        >
          <summary className="min-h-11 cursor-pointer py-2 font-semibold">
            Action timeline
          </summary>
          {replay.steps.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No individual actions were recorded.
            </p>
          )}
          <div className="max-h-[36rem] overflow-y-auto">
            {phases.map((street) => {
              const steps = replay.steps.filter(
                ({ event }) => event.street === street,
              );
              if (!steps.length) return null;
              return (
                <section className="space-y-1 pb-2" key={street}>
                  <h3 className="sticky top-0 bg-card py-1 text-xs font-semibold capitalize text-muted-foreground">
                    {street}
                  </h3>
                  {steps.map(({ event, index, after, contribution }) => {
                    const value =
                      event.kind === "return"
                        ? event.amount
                        : "contributed" in event
                          ? (event.contributed ?? contribution)
                          : null;
                    return (
                      <button
                        type="button"
                        key={index}
                        aria-current={step === index ? "step" : undefined}
                        onClick={() => seek(index)}
                        className={
                          "grid min-h-11 w-full gap-0.5 rounded border px-2 py-1 text-left text-xs " +
                          (step === index
                            ? "border-primary bg-primary/10"
                            : "border-transparent hover:bg-muted")
                        }
                      >
                        <span className="font-medium">
                          <span className="text-muted-foreground">
                            #{index}{" "}
                          </span>
                          {"seat" in event ? names[event.seat] + " · " : ""}
                          {replayAction(event)}
                          {"raiseTo" in event && event.raiseTo !== null
                            ? " to " + amount(event.raiseTo)
                            : ""}
                          {"seat" in event && positions.get(event.seat)
                            ? " · " + positions.get(event.seat)
                            : ""}
                        </span>
                        <span className="text-muted-foreground">
                          {event.kind === "post" ? "Forced · " : ""}
                          {"contributed" in event
                            ? "Contributed " + amount(value) + " · "
                            : event.kind === "return"
                              ? "Returned " + amount(value) + " · "
                              : ""}
                          {("allIn" in event && event.allIn) ||
                          event.kind === "all_in"
                            ? "All-in · "
                            : ""}
                          Pot {amount(after.pot)}
                        </span>
                      </button>
                    );
                  })}
                </section>
              );
            })}
          </div>
        </details>
      </div>
      <ReplayMath
        input={input}
        sequence={state.event?.sequence ?? null}
        full={full}
        names={names}
        replay={replay}
        stored={adjustment}
      />
      <StudyPanel hand={input.hand.id} state={state} {...study} />
    </div>
  );
}
