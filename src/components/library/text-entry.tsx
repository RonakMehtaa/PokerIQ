"use client";
import { Dictation } from "./dictation";
import {
  reconstruct,
  studyAssumptions,
} from "@/application/poker/library/natural";
import { useRef, useState } from "react";
import { Field, Select, Tap, primary } from "@/components/live/controls";
import { CardPicker } from "@/components/ui/card-picker";
import { Card } from "@/components/ui/card";
import { isCard } from "@/domain/poker/validate";
import { bettingStreets } from "@/domain/poker/ledger";
import type {
  BuilderDraft,
  BuilderAction,
  BuilderSeat,
} from "@/application/poker/library/model";
import {
  extent,
  forced,
  freshTable,
  labelsFor,
  ledgerFor,
  posts,
  scaleOf,
  stageOf,
  through,
  type Round,
} from "@/application/poker/library/text-entry";
import { amountText, Cards } from "./display";

const examples = {
  preflop: "UTG raises to 6, CO calls, I call, BB calls. Everyone else folds.",
  flop: "BB checks, UTG bets 15, CO folds, I call, BB folds.",
  turn: "UTG checks, I bet 30, UTG calls.",
  river: "UTG checks, I check back.",
};
const caps = (s: string) => s[0].toUpperCase() + s.slice(1);
const asCards = (cards: (string | null)[]) =>
  cards.map((c) => (isCard(c) ? c : null));
function snapshot(d: BuilderDraft, street: Round) {
  try {
    const part = through(d, street);
    if (!part.actions.length && part.seats.length >= 2 && part.button)
      part.actions = posts(part);
    return { state: ledgerFor(part) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Check setup." };
  }
}
function description(a: BuilderAction) {
  if (a.kind === "raise") return "raise to " + a.target;
  if (a.kind === "all_in")
    return "all-in" + (a.target ? " to " + a.target : "");
  return (a.kind.replaceAll("_", " ") + " " + a.amount).trim();
}

export function TextEntry({
  draft: d,
  update,
  persist,
  street,
  go,
  manual,
}: {
  draft: BuilderDraft;
  update: (d: BuilderDraft) => void;
  persist: (d: BuilderDraft) => void;
  street: Round;
  go: (s: Round) => void;
  manual: () => void;
}) {
  const [listening, setListening] = useState(false);
  const [conversion, setConversion] = useState<{
    source: BuilderDraft;
    round: Round;
    result?: ReturnType<typeof reconstruct>["result"];
    change?: string;
    error?: string;
  }>();
  const current =
    conversion?.source === d && conversion.round === street ? conversion : null;
  const preview = current?.result;
  const display = preview?.candidate ?? d;
  const assumptions = studyAssumptions(display);
  const box = useRef<HTMLTextAreaElement>(null);
  const labels = labelsFor(d);
  const hero = display.seats.find((s) => s.index === display.hero);
  const stack = d.defaultStack ?? d.seats[0]?.start ?? "";
  const known = asCards([
    ...d.board,
    ...d.seats.flatMap((s) => s.cards),
    ...(d.runouts ?? []).flat(),
  ]);
  const stage = stageOf(street);
  const slots =
    street === "preflop"
      ? []
      : street === "flop"
        ? [0, 1, 2]
        : [extent(street) - 1];
  const boardReady =
    d.board.slice(0, extent(street)).filter(Boolean).length === extent(street);
  const { state, error } = snapshot(
    d,
    boardReady ? street : bettingStreets[Math.max(0, stage - 1)],
  );
  const shown = preview?.state ?? state;
  const amount = (n: bigint | null | undefined) => amountText(n, scaleOf(d));
  const applied = d.actions.filter((a) => a.street === street);
  const actions = preview?.actions ?? applied;
  const lines = (list: BuilderAction[]) =>
    list
      .filter((a) => !forced(a) && a.kind !== "return")
      .map((a) => labels.get(a.seat) + " " + description(a));
  const value = d.streetText?.[street] ?? lines(applied).join(", ");
  const dirty = d.streetText?.[street] !== undefined;
  const latest = bettingStreets.findLast(
    (s) => stageOf(s) < stage && d.actions.some((a) => a.street === s),
  );
  const next = bettingStreets[stage + 1];
  function changeText(text: string | undefined) {
    persist({ ...d, streetText: { ...d.streetText, [street]: text } });
  }
  function editAction(item: BuilderAction) {
    const editable = actions.filter((a) => !forced(a) && a.kind !== "return");
    const rows = lines(editable);
    const i = editable.indexOf(item);
    const start = rows.slice(0, i).reduce((n, r) => n + r.length + 1, 0);
    changeText(rows.join("\n"));
    requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.setSelectionRange(start, start + rows[i].length);
    });
  }
  function convert() {
    try {
      setConversion({
        source: d,
        round: street,
        ...reconstruct(d, street, value),
      });
    } catch (e) {
      setConversion({
        source: d,
        round: street,
        error: e instanceof Error ? e.message : "Check the actions.",
      });
    }
  }
  function apply() {
    if (!preview) return;
    if (
      preview.conflict &&
      !confirm(
        "Later entries conflict with this edit. " +
          preview.conflict +
          " Clear later actions, board cards and results?",
      )
    )
      return;
    const changed = preview.conflict ? preview.trimmed : preview.candidate;
    update({
      ...changed,
      streetText: { ...changed.streetText, [street]: undefined },
    });
    setConversion(undefined);
    if (
      preview.actions.length > 0 &&
      !preview.state.nextActor &&
      next &&
      preview.state.remainingSeats!.length > 1 &&
      !d.board[extent(street)]
    )
      go(next);
  }
  function setup(changes: Partial<BuilderDraft>, reset = false) {
    const changed = { ...d, ...changes };
    if (
      d.actions.length ||
      (reset && Object.values(d.streetText ?? {}).some(Boolean))
    ) {
      let issue = reset
        ? "Changing table size or stakes requires new posts."
        : "";
      if (!issue)
        try {
          ledgerFor(changed);
        } catch (e) {
          issue = e instanceof Error ? e.message : "Invalid line.";
        }
      if (issue) {
        if (
          !confirm(issue + " Clear actions, board and results to change setup?")
        )
          return;
        update({
          ...changed,
          actions: [],
          natural: {},
          inferredSuits: {},
          stackGuess: undefined,
          board: Array(5).fill(null),
          pots: [],
          runouts: [],
          complete: false,
          streetText: {},
          seats: changed.seats.map((s) => ({ ...s, end: "" })),
        });
        go("preflop");
        return;
      }
    }
    update(changed);
  }
  function seatChange(s: BuilderSeat) {
    setup({ seats: d.seats.map((row) => (row.index === s.index ? s : row)) });
  }
  function accessible(i: number) {
    if (i === 0) return true;
    const prev = bettingStreets[i - 1];
    const before = snapshot(d, prev).state;
    return Boolean(
      d.actions.length &&
      before &&
      before.street === prev &&
      before.nextActor === null &&
      before.remainingSeats &&
      before.remainingSeats.length > 1 &&
      before.minimumFullRaise !== null &&
      d.board.slice(0, extent(prev)).filter(Boolean).length === extent(prev),
    );
  }
  const expected = shown?.nextActor;
  const pending = expected ? labels.get(expected) : null;
  return (
    <div className="space-y-3">
      <Card className="space-y-3 p-3">
        <fieldset className="min-w-0 space-y-3" disabled={!!preview}>
          <div className="grid grid-cols-2 gap-2 min-[375px]:grid-cols-3 sm:grid-cols-4 lg:grid-cols-7">
            <Select
              label="Table size"
              value={d.capacity}
              onChange={(e) => {
                const count = Number(e.target.value);
                const table = freshTable(d, count, stack);
                if (hero) table.seats[0] = { ...hero, index: 1, end: "" };
                setup(table, true);
              }}
            >
              {Array.from({ length: 9 }, (_, i) => (
                <option key={i} value={i + 2}>
                  {i + 2} seats
                </option>
              ))}
            </Select>
            <Select
              label="Game"
              value={d.mode}
              onChange={(e) =>
                setup(
                  { mode: e.target.value === "cash" ? "cash" : "tournament" },
                  true,
                )
              }
            >
              <option value="cash">Cash</option>
              <option value="tournament">Tournament</option>
            </Select>
            <Field
              numeric
              label="Small blind"
              value={d.small}
              onChange={(e) => setup({ small: e.target.value }, true)}
            />
            <Field
              numeric
              label="Big blind"
              value={d.big}
              onChange={(e) => setup({ big: e.target.value }, true)}
            />
            <Field
              numeric
              label="Ante"
              placeholder="None"
              value={d.ante}
              onChange={(e) => setup({ ante: e.target.value }, true)}
            />
            <Field
              numeric
              label="Default stack"
              value={stack}
              onChange={(e) =>
                setup({
                  defaultStack: e.target.value,
                  seats: d.seats.map((s) =>
                    s.start === stack || !s.start
                      ? { ...s, start: e.target.value }
                      : s,
                  ),
                })
              }
            />
            <Select
              label="Hero position"
              value={display.hero}
              onChange={(e) => {
                const target = Number(e.target.value);
                if (target === d.hero) return;
                setup({
                  hero: target,
                  seats: d.seats.map((s) =>
                    s.index === target
                      ? { ...s, cards: hero?.cards ?? [null, null] }
                      : s.index === d.hero
                        ? {
                            ...s,
                            cards: d.seats.find((row) => row.index === target)!
                              .cards,
                          }
                        : s,
                  ),
                });
              }}
            >
              {!hero && <option value={0}>Choose</option>}
              {[...labels].map(([seat, label]) => (
                <option key={seat} value={seat}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-wrap items-start justify-between gap-3">
            {hero && (
              <CardPicker
                key={d.hero}
                title="Hero cards"
                labels={["Card 1", "Card 2"]}
                cards={asCards(hero.cards)}
                known={known}
                onChange={(cards) => seatChange({ ...hero, cards })}
              />
            )}
            <details className="min-w-0 text-sm">
              <summary className="cursor-pointer py-3 font-medium">
                Stacks · {d.mode === "cash" ? d.currency : "chips"}
              </summary>
              <div className="grid grid-cols-3 gap-2">
                {display.seats.map((s) => (
                  <Field
                    key={s.index}
                    numeric
                    label={labels.get(s.index) + " stack"}
                    value={s.start}
                    onChange={(e) =>
                      seatChange({
                        ...s,
                        start: e.target.value,
                        defaulted: false,
                      })
                    }
                  />
                ))}
              </div>
            </details>
          </div>
        </fieldset>
      </Card>
      <div className="flex flex-wrap items-center gap-1">
        {bettingStreets.map((s, i) => (
          <Tap
            className="px-2"
            key={s}
            selected={s === street}
            disabled={!accessible(i)}
            onClick={() => {
              go(s);
              setConversion(undefined);
            }}
          >
            {caps(s)}
          </Tap>
        ))}
        <Tap
          className="ml-auto border-transparent bg-transparent text-primary"
          onClick={manual}
        >
          Manual entry
        </Tap>
      </div>
      <div className="grid min-w-0 items-start gap-3 lg:grid-cols-2">
        <Card className="min-w-0 space-y-2 p-3">
          <div className="flex items-center justify-between gap-1 text-sm">
            <strong>
              {preview ? "Preview pot" : "Pot"} {amount(shown?.pot)}
            </strong>
            <span className="text-primary">
              {!boardReady && !preview
                ? "Pick " + street + " cards"
                : pending
                  ? "Next · " + pending
                  : shown?.remainingSeats?.length === 1
                    ? "Hand closed"
                    : shown?.minimumFullRaise == null
                      ? "Check setup"
                      : "Round closed"}
            </span>
          </div>
          <div
            className={
              "relative mx-auto w-full max-w-md rounded-[44%] border-2 border-emerald-700/60 bg-emerald-950/90 " +
              (labels.size > 7 ? "h-80" : "h-60")
            }
            aria-label="Study table"
          >
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-xs text-emerald-100">
              {display.board.slice(0, extent(street)).some(Boolean) && (
                <span className="text-foreground">
                  <Cards
                    cards={display.board.slice(0, extent(street))}
                    label="Study board"
                  />
                </span>
              )}
              <span>{shown?.activeSeats?.length ?? "?"} active</span>
            </div>
            {[...labels].map(([seat, label], i) => {
              const a = (2 * Math.PI * i) / labels.size;
              const p = shown?.players?.get(seat);
              return (
                <div
                  key={seat}
                  className={
                    "absolute grid w-[21%] max-w-20 -translate-x-1/2 -translate-y-1/2 rounded-lg border bg-card px-0.5 py-1 text-center text-xs tabular-nums " +
                    (seat === expected
                      ? "border-primary ring-1 ring-primary"
                      : p?.folded
                        ? "border-transparent opacity-60"
                        : "border-border")
                  }
                  style={{
                    left: 50 + 39 * Math.sin(a) + "%",
                    top: 50 - 38 * Math.cos(a) + "%",
                  }}
                >
                  <strong>
                    {label}
                    {seat === display.hero ? " · H" : ""}
                  </strong>
                  <span className="overflow-x-auto">
                    {amount(p?.remaining)}
                  </span>
                  {(p?.folded || p?.allIn) && (
                    <span>{p.folded ? "Folded" : "All-in"}</span>
                  )}
                </div>
              );
            })}
          </div>
          {!applied.length && street === "preflop" && (
            <p className="text-xs text-muted-foreground">
              Preview includes automatic blinds and any antes.
            </p>
          )}
          {latest && latest !== street && !actions.length && (
            <p className="text-sm">
              {caps(latest)} confirmed ·{" "}
              {lines(d.actions.filter((a) => a.street === latest)).join(", ")}
            </p>
          )}
          {error && <p className="text-sm">{error}</p>}
        </Card>
        <Card className="min-w-0 space-y-3 p-3">
          {!!slots.length && (
            <fieldset disabled={!!preview} className="min-w-0">
              <CardPicker
                key={street}
                title={caps(street) + " board"}
                labels={slots.map((i) => "Slot " + (i + 1))}
                cards={asCards(slots.map((i) => display.board[i]))}
                known={known}
                onChange={(cards) => {
                  if (
                    boardReady &&
                    cards.includes(null) &&
                    (d.actions.some((a) => stageOf(a.street) >= stage) ||
                      d.board.slice(extent(street)).some(Boolean)) &&
                    !confirm(
                      "Removing this card leaves the board incomplete. Replace it before continuing. Existing actions will be kept.",
                    )
                  )
                    return;
                  update({
                    ...d,
                    board: d.board.map((card, i) =>
                      slots.includes(i) ? cards[slots.indexOf(i)] : card,
                    ),
                  });
                }}
              />
            </fieldset>
          )}
          <label className="grid gap-1 font-semibold">
            {caps(street)} actions
            <textarea
              ref={box}
              className="min-h-24 w-full rounded-lg border border-border bg-background p-3 text-base font-normal"
              maxLength={4000}
              value={value}
              onChange={(e) => changeText(e.target.value)}
              placeholder={
                street === "preflop" && labels.size === 2
                  ? "BTN opens to 3BB, BB calls"
                  : examples[street]
              }
            />
          </label>
          {!preview && (
            <Dictation
              key={street}
              value={value}
              change={changeText}
              recording={setListening}
            />
          )}
          <details className="text-sm text-muted-foreground">
            <summary className="cursor-pointer text-foreground">
              Syntax guide
            </summary>
            <p className="mt-2">
              Separate actions with commas, periods or new lines. Use positions,
              I, Hero or villain. Try “Two limpers, I make it 12 with KQs” or
              “Flop is K 7 4 rainbow, checks around”. Review inferred seats,
              checks, folds and suits under Assumptions. Replace the field with
              “Actually the limpers were UTG and CO” or “The turn was a diamond”
              to correct a hand.
            </p>
            <p className="mt-2">
              Open 6 and raise 6 mean raise to 6. Raise by 4 adds 4 to the
              current bet. Call amounts are chips added. Try “BB checks, I bet
              half pot, BB calls”, 3BB, 50% pot, third pot or shove. Pot sizes
              round to the nearest table unit.
            </p>
          </details>
          {current?.error && (
            <p role="alert" className="break-words text-sm text-destructive">
              {current.error}
            </p>
          )}
          <div className="flex flex-wrap gap-2 empty:hidden">
            {!preview && (dirty || !applied.length) && (
              <Tap
                className={primary}
                disabled={listening || !value.trim()}
                onClick={convert}
              >
                Convert
              </Tap>
            )}
            {dirty && (
              <Tap onClick={() => changeText(undefined)}>Discard edits</Tap>
            )}
            {next && accessible(stage + 1) && !dirty && !preview && (
              <Tap onClick={() => go(next)}>Next · {caps(next)}</Tap>
            )}
          </div>
          {current?.change && (
            <p className="text-sm font-medium text-primary">
              Preview · {current.change}
            </p>
          )}
          {!!assumptions.length && (
            <details className="text-sm rounded-md border border-border p-2">
              <summary className="cursor-pointer font-medium">
                Assumptions ({assumptions.length})
              </summary>
              <ul className="list-disc pl-5 space-y-1 pt-2">
                {assumptions.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </details>
          )}
          {(!!actions.length || preview) && (
            <div className="space-y-2 text-sm">
              <strong>
                {preview
                  ? "Preview · check before applying"
                  : "Confirmed actions"}
              </strong>
              <div className="flex flex-wrap gap-1">
                {actions.map((a, i) => (
                  <button
                    type="button"
                    className="rounded border border-border px-2 py-2 enabled:hover:border-primary disabled:text-muted-foreground"
                    disabled={
                      forced(a) || a.kind === "return" || !!current?.change
                    }
                    key={i}
                    onClick={() => editAction(a)}
                    aria-label={
                      "Edit " + labels.get(a.seat) + " " + description(a)
                    }
                  >
                    {labels.get(a.seat)} {description(a)}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                {current?.change
                  ? "Edit the text to revise this preview."
                  : "Select an action to edit it."}{" "}
                Replace the field with a correction such as “Villain had 500”.
              </p>
              {preview && (
                <>
                  {preview.conflict && (
                    <p role="alert">
                      Conflict with later entries. {preview.conflict} Confirming
                      this change will ask before clearing later streets and
                      results.
                    </p>
                  )}
                  <Tap className={primary + " w-full"} onClick={apply}>
                    {current?.change?.includes("bet and Hero call")
                      ? "Confirm both bet and call"
                      : "Confirm " + street}
                  </Tap>
                </>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
