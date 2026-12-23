"use client";
import { LabReview } from "./lab-review";
import { reviewStudy } from "@/app/(workspace)/hand-lab/review";
import {
  extent,
  posts,
  ledgerFor,
  through,
  labelsFor,
  freshTable,
  stageOf,
} from "@/application/poker/library/text-entry";
import { TextEntry } from "./text-entry";
import { bettingStreets } from "@/domain/poker/ledger";
import { Checkpoint, LabShelf } from "./lab";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Field, Select, Tap, primary } from "@/components/live/controls";
import { CardPicker } from "@/components/ui/card-picker";
import { Card } from "@/components/ui/card";
import { isCard } from "@/domain/poker/validate";
import {
  streets,
  verbs,
  type BuilderAction,
  type BuilderDraft,
  type BuilderPot,
  type BuilderSeat,
} from "@/application/poker/library/model";
import type { LiveSession } from "@/application/poker/live/model";
import { handRequest } from "./hand-controls";
import { amountText } from "./display";

const freshSeat = (index: number): BuilderSeat => ({
  index,
  alias: "",
  start: "",
  end: "",
  cards: [null, null],
});
const freshPot: BuilderPot = {
  gross: "",
  rake: "",
  fees: "",
  eligible: null,
  awards: [],
};
const freshAction: BuilderAction = {
  street: "preflop",
  seat: 1,
  kind: "call",
  amount: "",
  target: "",
  allIn: false,
};
type Preview = {
  issues: { code: string; message: string; severity: string }[];
  pot: string | null;
  players: {
    seat: number;
    remaining: string | null;
    total: string;
    folded: boolean;
    allIn: boolean;
  }[];
};
const asCards = (cards: (string | null)[]) =>
  cards.map((c) => (isCard(c) ? c : null));
const streetLabel = (s: string) => s[0].toUpperCase() + s.slice(1);
const verbLabel = (s: string) => s.replaceAll("_", " ");

export function DetailedBuilder({
  copy,
  lab = false,
  owner,
  id,
  expected,
  initial,
  sessions,
  tournaments,
  imported,
}: {
  copy?: BuilderDraft;
  lab?: boolean;
  owner: string;
  id: string;
  expected: string | null;
  initial: BuilderDraft;
  sessions: (LiveSession & { tournamentId: string | null })[];
  tournaments: { id: string; label: string | null; native_id: string | null }[];
  imported: boolean;
}) {
  const [manual, setManual] = useState(false);
  const [draft, setDraft] = useState(initial);
  const [identity, setIdentity] = useState(id);
  const [snapshots, setSnapshots] = useState<BuilderDraft[]>([]);
  const [chair, setChair] = useState(1);
  const [street, setStreet] = useState<BuilderAction["street"]>("preflop");
  const [entry, setEntry] = useState<BuilderAction>(freshAction);
  const [edit, setEdit] = useState<number | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const [view, setView] = useState<React.ReactNode>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [checkpoint, setCheckpoint] = useState("all");
  const key = lab
    ? "pokeriq:lab:v1:" + owner
    : `pokeriq:builder:v1:${owner}:${expected ? id : "new"}`;
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const value = localStorage.getItem(key);
        if (!value) return;
        const parsed = JSON.parse(value) as {
          id: string;
          draft: BuilderDraft;
          expected: string | null;
        };
        if (parsed.expected === expected) {
          setDraft(parsed.draft);
          if (lab)
            setStreet(
              bettingStreets.findLast(
                (s) => parsed.draft.streetText?.[s] !== undefined,
              ) ??
                bettingStreets.findLast((s) =>
                  parsed.draft.actions.some((a) => a.street === s),
                ) ??
                "preflop",
            );
          setIdentity(parsed.id);
          setNotice("Local draft restored.");
        }
      } catch {
        /* Local browser storage is optional. */
      }
    });
  }, [key, expected, lab]);
  function persist(value: BuilderDraft) {
    setView(null);
    setCheckpoint("all");
    setNotice("");
    setDraft(value);
    setPreview(null);
    try {
      localStorage.setItem(
        key,
        JSON.stringify({ id: identity, draft: value, expected }),
      );
    } catch {
      if (lab) setNotice("Storage unavailable. Draft recovery disabled.");
    }
  }
  function openStudy(value: BuilderDraft) {
    persist(value);
    setSnapshots([]);
    setManual(false);
    setChair(1);
    setEntry(freshAction);
    setEdit(null);
    setStreet("preflop");
    setError("");
    setConfirmed(false);
  }
  async function analyse() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await reviewStudy(
        owner,
        { ...draft, streetText: undefined, natural: undefined },
        checkpoint,
        confirmed,
      );
      if (result.view) {
        setView(<LabReview {...result.view} />);
        window.scrollTo(0, 0);
      } else setError(result.error ?? "Could not review this hand.");
    } catch {
      setError("Review unavailable. Check your connection and sign-in.");
    } finally {
      setBusy(false);
    }
  }
  function update(value: BuilderDraft) {
    if (
      lab &&
      manual &&
      (draft.actions.some((a) => stageOf(a.street) > stageOf(street)) ||
        draft.board.slice(extent(round)).some(Boolean))
    ) {
      try {
        ledgerFor(value);
      } catch (e) {
        if (
          !confirm(
            (e instanceof Error ? e.message : "Invalid later actions.") +
              " Clear later streets and results?",
          )
        )
          return;
        value = through(value, round);
      }
    }
    if (lab && manual && value.actions !== draft.actions)
      value = { ...value, natural: undefined };
    const before =
      lab &&
      !manual &&
      draft.streetText?.[round] !== undefined &&
      value.streetText?.[round] === undefined
        ? { ...draft, streetText: { ...draft.streetText, [round]: undefined } }
        : draft;
    setSnapshots((s) => [...s.slice(-19), before]);
    persist(value);
  }
  function field<K extends keyof BuilderDraft>(key: K, value: BuilderDraft[K]) {
    update({ ...draft, [key]: value });
  }
  const round =
    street === "showdown" || street === "settlement" ? "river" : street;
  const pendingText =
    lab && Object.values(draft.streetText ?? {}).some((v) => v !== undefined);
  const labels = lab ? labelsFor(draft) : null;
  function manualPlayers() {
    if (!lab || !manual) return null;
    try {
      const part = through(draft, round);
      if (edit !== null)
        part.actions = draft.actions.filter(
          (a, i) =>
            stageOf(a.street) < stageOf(street) ||
            (a.street === street && i < edit && street !== "showdown"),
        );
      const snapshot = ledgerFor(part);
      return street === "showdown"
        ? snapshot.remainingSeats
        : snapshot.activeSeats;
    } catch {
      return null;
    }
  }
  const allowed = manualPlayers();
  const selected = draft.seats.find((s) => s.index === chair);
  const allCards = asCards([
    ...draft.board,
    ...(draft.runouts ?? []).flat(),
    ...draft.seats.flatMap((s) => s.cards),
  ]);
  function updateSeat(seat: BuilderSeat) {
    field(
      "seats",
      draft.seats.map((s) => (s.index === seat.index ? seat : s)),
    );
  }
  function occupy() {
    if (!selected) {
      field("seats", [...draft.seats, freshSeat(chair)]);
      return;
    }
    update({
      ...draft,
      seats: draft.seats.filter((s) => s.index !== chair),
      button: draft.button === chair ? 0 : draft.button,
      hero: draft.hero === chair ? 0 : draft.hero,
      actions: draft.actions.filter((a) => a.seat !== chair),
      pots: draft.pots.map((p) => ({
        ...p,
        awards: p.awards.filter((a) => a.seat !== chair),
        eligible: p.eligible?.filter((s) => s !== chair) ?? null,
      })),
    });
  }
  function add(kind: BuilderAction["kind"]) {
    const seat = draft.seats.some((s) => s.index === entry.seat)
      ? entry.seat
      : draft.seats[0]?.index;
    if (!seat || (allowed && !allowed.includes(seat) && kind !== "return")) {
      setError(
        lab
          ? "Choose an active player."
          : "Occupy a seat before recording an action.",
      );
      return;
    }
    const actions = [...draft.actions],
      next = { ...entry, street, seat, kind };
    if (lab) {
      if (!["raise", "all_in"].includes(kind)) next.target = "";
      if (["fold", "check", "show", "muck"].includes(kind)) next.amount = "";
    }
    if (edit === null) actions.push(next);
    else actions.splice(edit, 1, next);
    field("actions", actions);
    setEntry({ ...freshAction, seat, street });
    setEdit(null);
    setError("");
  }
  function swap(index: number, next: number) {
    const actions = [...draft.actions];
    [actions[index], actions[next]] = [actions[next], actions[index]];
    field("actions", actions);
  }
  function options(blank: string, actor = false) {
    return (
      <>
        <option value={0}>{blank}</option>
        {draft.seats
          .filter((s) => !actor || !allowed || allowed.includes(s.index))
          .map((s) => (
            <option key={s.index} value={s.index}>
              {s.index} · {labels?.get(s.index) ?? (s.alias || "Occupied")}
            </option>
          ))}
      </>
    );
  }
  function pot(index: number, value: BuilderPot) {
    field(
      "pots",
      draft.pots.map((p, i) => (i === index ? value : p)),
    );
  }
  async function submit(action: "build" | "preview") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await handRequest({
        action,
        id: identity,
        expected,
        draft,
      });
      if (action === "preview") setPreview(response as Preview);
      else {
        try {
          localStorage.removeItem(key);
        } catch {
          /* Save already committed. */
        }
        router.replace("/hand-history/" + response.id);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "The hand could not be saved.");
    } finally {
      setBusy(false);
    }
  }
  function defaults(id: string) {
    const session = sessions.find((s) => s.id === id);
    if (!session) return;
    const s = session.settings;

    update({
      ...draft,
      mode: session.mode,
      currency: s.currency,
      scale: session.mode === "cash" ? s.scale : 0,
      capacity: s.capacity,
      small: s.small,
      big: s.big,
      ante: s.ante,
      tournament:
        session.mode === "tournament"
          ? (session.tournamentId ?? session.settings.venue)
          : "",
      seats: draft.seats.filter((x) => x.index <= s.capacity),
      button: draft.button > s.capacity ? 0 : draft.button,
      hero: draft.hero > s.capacity ? 0 : draft.hero,
    });
  }
  const currentBoard =
    street === "flop"
      ? [0, 1, 2]
      : street === "turn"
        ? [3]
        : street === "river"
          ? [4]
          : [];
  const streetActions = draft.actions
    .map((a, i) => ({ a, i }))
    .filter((item) => item.a.street === street);
  if (lab && view)
    return (
      <div className="mx-auto max-w-6xl space-y-4">
        <Tap onClick={() => setView(null)}>Back to draft</Tap>
        <h1 className="text-xl font-semibold">
          Hand Lab ·{" "}
          {checkpoint.startsWith("#")
            ? "Through Hero action " + (Number(checkpoint.slice(1)) + 1)
            : checkpoint === "all"
              ? "Entire scenario"
              : checkpoint}
        </h1>
        {view}
      </div>
    );
  return (
    <div className="mx-auto max-w-5xl min-w-0 space-y-4">
      {copy && (
        <Tap
          onClick={() => {
            if (
              confirm(
                "Replace this draft with a hypothetical copy, excluding results?",
              )
            )
              openStudy(copy);
          }}
        >
          Load historical copy
        </Tap>
      )}
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        {lab ? (
          <LabShelf
            storageKey={key}
            draft={draft}
            open={openStudy}
            reset={() => {
              const reset = manual
                ? initial
                : freshTable(
                    {
                      ...initial,
                      mode: draft.mode,
                      small: draft.small,
                      big: draft.big,
                      ante: draft.ante,
                      scale: draft.scale,
                      currency: draft.currency,
                    },
                    draft.capacity,
                    draft.defaultStack || "200",
                  );
              openStudy(reset);
            }}
          />
        ) : (
          <>
            <Link
              className="inline-flex min-h-11 items-center text-sm font-medium text-primary"
              href={expected ? "/hand-history/" + id : "/hand-history"}
            >
              Back to {expected ? "hand" : "library"}
            </Link>
            <h1 className="text-2xl font-semibold sm:text-3xl">
              Detailed hand builder
            </h1>
            <p className="text-sm text-muted-foreground">
              Reconstruct a completed hand for post-session review. Leave
              unobserved amounts and cards blank.
            </p>
          </>
        )}{" "}
        {imported && (
          <p className="rounded border border-border p-2 text-sm">
            Saving adds a manual correction. Earlier revisions and the original
            source remain available.
          </p>
        )}
        {lab && !manual ? (
          <TextEntry
            draft={draft}
            update={update}
            persist={persist}
            street={round}
            go={setStreet}
            manual={() => {
              if (pendingText) {
                if (
                  !confirm(
                    "Discard unconfirmed text and switch to manual entry?",
                  )
                )
                  return;
                persist({ ...draft, streetText: {} });
              }
              setManual(true);
              setChair(draft.hero || 1);
              setEdit(null);
              setEntry(freshAction);
            }}
          />
        ) : (
          <>
            {lab && (
              <Tap
                onClick={() => {
                  setManual(false);
                  setStreet(round);
                }}
              >
                Text entry
              </Tap>
            )}
            <Card className="space-y-3 p-3 sm:p-4">
              <h2 className="font-semibold">Table setup</h2>
              {!expected && sessions.length > 0 && (
                <Select
                  label="Apply live session defaults"
                  defaultValue=""
                  onChange={(e) => defaults(e.target.value)}
                >
                  <option value="">Choose a session</option>
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.settings.venue} · {s.settings.small}/{s.settings.big}
                    </option>
                  ))}
                </Select>
              )}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Select
                  label="Game type"
                  value={draft.mode}
                  disabled={Boolean(expected)}
                  onChange={(e) =>
                    field(
                      "mode",
                      e.target.value === "cash" ? "cash" : "tournament",
                    )
                  }
                >
                  <option value="cash">Cash</option>
                  <option value="tournament">Tournament</option>
                </Select>
                <Select
                  label="Table size"
                  value={draft.capacity}
                  onChange={(e) => {
                    const capacity = Number(e.target.value);
                    update({
                      ...draft,
                      capacity,
                      seats: draft.seats.filter((s) => s.index <= capacity),
                      ...(lab
                        ? {
                            actions: draft.actions.filter(
                              (a) => a.seat <= capacity,
                            ),
                          }
                        : {}),
                      hero: draft.hero > capacity ? 0 : draft.hero,
                      button: draft.button > capacity ? 0 : draft.button,
                    });
                    setChair(1);
                  }}
                >
                  {Array.from({ length: 9 }, (_, i) => (
                    <option key={i} value={i + 2}>
                      {i + 2} seats
                    </option>
                  ))}
                </Select>
                {!lab && (
                  <Field
                    label="Hand date and time (UTC)"
                    type="datetime-local"
                    value={draft.occurred.slice(0, 16)}
                    onChange={(e) =>
                      field(
                        "occurred",
                        e.target.value ? e.target.value + "Z" : "",
                      )
                    }
                  />
                )}
                {draft.mode === "cash" ? (
                  <>
                    <Field
                      label="Currency code"
                      value={draft.currency}
                      maxLength={3}
                      onChange={(e) =>
                        field("currency", e.target.value.toUpperCase())
                      }
                    />
                    <Select
                      label="Decimal places"
                      value={draft.scale}
                      onChange={(e) => field("scale", Number(e.target.value))}
                    >
                      {Array.from({ length: 7 }, (_, i) => (
                        <option key={i}>{i}</option>
                      ))}
                    </Select>
                  </>
                ) : lab ? (
                  <p className="text-sm">Amounts in tournament chips</p>
                ) : (
                  <>
                    <Select
                      label="Existing tournament"
                      value={
                        tournaments.some((t) => t.id === draft.tournament)
                          ? draft.tournament
                          : ""
                      }
                      onChange={(e) => field("tournament", e.target.value)}
                    >
                      <option value="">New tournament</option>
                      {tournaments.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label ?? t.native_id ?? "Unnamed tournament"}
                        </option>
                      ))}
                    </Select>
                    {!tournaments.some((t) => t.id === draft.tournament) && (
                      <Field
                        label="Tournament name"
                        value={draft.tournament}
                        onChange={(e) => field("tournament", e.target.value)}
                      />
                    )}
                  </>
                )}
                <Field
                  numeric
                  label="Small blind"
                  value={draft.small}
                  onChange={(e) => field("small", e.target.value)}
                />
                <Field
                  numeric
                  label="Big blind"
                  value={draft.big}
                  onChange={(e) => field("big", e.target.value)}
                />
                <Field
                  numeric
                  label="Ante"
                  value={draft.ante}
                  onChange={(e) => field("ante", e.target.value)}
                />
                <Select
                  label="Dealer button"
                  value={draft.button}
                  onChange={(e) => field("button", Number(e.target.value))}
                >
                  {options("Unknown")}
                </Select>
                <Select
                  label="Hero seat"
                  value={draft.hero}
                  onChange={(e) => field("hero", Number(e.target.value))}
                >
                  {options("Unknown")}
                </Select>
              </div>
              <div
                className="relative mx-auto h-56 w-full max-w-xl overflow-hidden rounded-[45%] border-2 border-emerald-700/50 bg-emerald-950/70 sm:h-64"
                aria-label="Poker table"
              >
                <div className="absolute inset-0 grid place-items-center text-xs text-emerald-100/80">
                  Select a seat
                </div>
                {Array.from({ length: draft.capacity }, (_, i) => {
                  const angle = (2 * Math.PI * i) / draft.capacity,
                    s = draft.seats.find((s) => s.index === i + 1);
                  return (
                    <Tap
                      key={i}
                      aria-label={`Seat ${i + 1}${s ? " occupied" : " empty"}`}
                      selected={chair === i + 1}
                      onClick={() => setChair(i + 1)}
                      className="absolute -translate-x-1/2 -translate-y-1/2 px-1 tabular-nums"
                      style={{
                        left: `${50 + 39 * Math.sin(angle)}%`,
                        top: `${50 - 35 * Math.cos(angle)}%`,
                      }}
                    >
                      {i + 1}
                      {draft.hero === i + 1
                        ? " H"
                        : draft.button === i + 1
                          ? " D"
                          : ""}
                    </Tap>
                  );
                })}
              </div>
              <div className="space-y-2 rounded-md border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-medium">Seat {chair}</h3>
                  <Tap onClick={occupy}>
                    {selected ? "Remove seat and its actions" : "Occupy seat"}
                  </Tap>
                </div>
                {selected && (
                  <>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      <Field
                        label="Player alias"
                        value={selected.alias}
                        maxLength={80}
                        onChange={(e) =>
                          updateSeat({ ...selected, alias: e.target.value })
                        }
                      />
                      <Field
                        numeric
                        label="Starting stack"
                        value={selected.start}
                        onChange={(e) =>
                          updateSeat({ ...selected, start: e.target.value })
                        }
                      />
                      <Field
                        numeric
                        label="Ending stack"
                        value={selected.end}
                        onChange={(e) =>
                          updateSeat({ ...selected, end: e.target.value })
                        }
                      />
                    </div>
                    {lab && chair !== draft.hero && (
                      <Field
                        label="Assumed range for equity (optional)"
                        placeholder="AA, KK, AKs"
                        value={selected.range ?? ""}
                        maxLength={500}
                        onChange={(e) =>
                          updateSeat({ ...selected, range: e.target.value })
                        }
                      />
                    )}
                    <CardPicker
                      key={chair}
                      title="Seat hole cards"
                      labels={["Card 1", "Card 2"]}
                      cards={asCards(selected.cards)}
                      known={allCards}
                      onChange={(cards) => updateSeat({ ...selected, cards })}
                    />
                  </>
                )}
              </div>
            </Card>
            <Card className="space-y-3 p-3 sm:p-4">
              <h2 className="font-semibold">Street reconstruction</h2>
              <div className="flex flex-wrap gap-1">
                {streets.map((s) => (
                  <Tap
                    key={s}
                    selected={street === s}
                    onClick={() => {
                      setStreet(s);
                      setEdit(null);
                    }}
                  >
                    {streetLabel(s)}
                  </Tap>
                ))}
              </div>
              {lab && street === "preflop" && (
                <Tap
                  disabled={
                    !draft.button ||
                    draft.seats.length < 2 ||
                    draft.actions.some((a) => a.street === "preflop")
                  }
                  onClick={() =>
                    field("actions", [...posts(draft), ...draft.actions])
                  }
                >
                  Post blinds and antes
                </Tap>
              )}
              {currentBoard.length > 0 && (
                <CardPicker
                  key={street}
                  title={streetLabel(street) + " board"}
                  labels={currentBoard.map((i) => `Slot ${i + 1}`)}
                  known={allCards}
                  cards={asCards(currentBoard.map((i) => draft.board[i]))}
                  onChange={(cards) =>
                    field(
                      "board",
                      draft.board.map((card, i) =>
                        currentBoard.includes(i)
                          ? cards[currentBoard.indexOf(i)]
                          : card,
                      ),
                    )
                  }
                />
              )}
              {currentBoard.length > 0 && (
                <details>
                  <summary className="py-2 text-sm">Additional runouts</summary>
                  {(draft.runouts ?? []).map((branch, number) => (
                    <CardPicker
                      key={street + number}
                      title={`Runout ${number + 1}`}
                      labels={currentBoard.map((i) => `Slot ${i + 1}`)}
                      known={allCards}
                      cards={asCards(currentBoard.map((i) => branch[i]))}
                      onChange={(cards) =>
                        field(
                          "runouts",
                          draft.runouts?.map((b, j) =>
                            j === number
                              ? b.map((card, i) =>
                                  currentBoard.includes(i)
                                    ? cards[currentBoard.indexOf(i)]
                                    : card,
                                )
                              : b,
                          ),
                        )
                      }
                    />
                  ))}
                  <Tap
                    disabled={(draft.runouts?.length ?? 0) >= 6}
                    onClick={() =>
                      field("runouts", [
                        ...(draft.runouts ?? []),
                        [null, null, null, null, null],
                      ])
                    }
                  >
                    Add runout
                  </Tap>
                </details>
              )}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Select
                  label="Actor"
                  value={
                    allowed && !allowed.includes(entry.seat) ? 0 : entry.seat
                  }
                  onChange={(e) =>
                    setEntry({ ...entry, seat: Number(e.target.value) })
                  }
                >
                  {options("Choose seat", true)}
                </Select>
                <Field
                  numeric
                  label="Contribution / return"
                  value={entry.amount}
                  onChange={(e) =>
                    setEntry({ ...entry, amount: e.target.value })
                  }
                />
                <Field
                  numeric
                  label="Raise to"
                  value={entry.target}
                  onChange={(e) =>
                    setEntry({ ...entry, target: e.target.value })
                  }
                />
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={entry.allIn}
                    onChange={(e) =>
                      setEntry({ ...entry, allIn: e.target.checked })
                    }
                  />
                  All-in flag
                </label>
              </div>
              <div className="flex flex-wrap gap-1">
                {verbs
                  .filter((v) =>
                    street === "showdown"
                      ? v === "show" || v === "muck"
                      : v !== "show" &&
                        v !== "muck" &&
                        (street === "preflop" ||
                          ![
                            "small_blind",
                            "big_blind",
                            "posted_blind",
                            "ante",
                            "dead_blind",
                            "straddle",
                          ].includes(v)),
                  )
                  .map((v) => (
                    <Tap key={v} onClick={() => add(v)}>
                      {verbLabel(v)}
                    </Tap>
                  ))}
              </div>
              {edit !== null && (
                <p className="text-sm text-primary">
                  Select an action button to apply your edit.
                </p>
              )}
              <ol className="divide-y divide-border">
                {streetActions.map(({ a, i }, index) => (
                  <li
                    key={i}
                    className="flex flex-wrap items-center gap-1 py-2 text-sm"
                  >
                    <span className="min-w-0 flex-1 break-words">
                      Seat {a.seat} · {verbLabel(a.kind)} {a.amount}
                      {a.target ? ` to ${a.target}` : ""}
                    </span>
                    <Tap
                      aria-label="Move action up"
                      disabled={index === 0}
                      onClick={() => swap(i, streetActions[index - 1].i)}
                    >
                      ↑
                    </Tap>
                    <Tap
                      aria-label="Move action down"
                      disabled={index === streetActions.length - 1}
                      onClick={() => swap(i, streetActions[index + 1].i)}
                    >
                      ↓
                    </Tap>
                    <Tap
                      onClick={() => {
                        setEntry(a);
                        setEdit(i);
                      }}
                    >
                      Edit
                    </Tap>
                    <Tap
                      onClick={() => {
                        field(
                          "actions",
                          draft.actions.filter((_, j) => j !== i),
                        );
                        setEdit(null);
                      }}
                    >
                      Delete
                    </Tap>
                  </li>
                ))}
              </ol>
            </Card>
            <details open={!lab}>
              <summary className="cursor-pointer py-2 font-semibold">
                Pots and awards {lab ? "(optional)" : ""}
              </summary>
              <Card className="space-y-3 p-3 sm:p-4">
                {draft.pots.map((p, i) => (
                  <section
                    className="space-y-2 rounded border border-border p-2"
                    key={i}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3>{i === 0 ? "Main pot" : `Side pot ${i}`}</h3>
                      <Tap
                        onClick={() =>
                          field(
                            "pots",
                            draft.pots.filter((_, j) => i !== j),
                          )
                        }
                      >
                        Remove pot
                      </Tap>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {(["gross", "rake", "fees"] as const).map((k) => (
                        <Field
                          numeric
                          key={k}
                          label={streetLabel(k)}
                          value={p[k]}
                          onChange={(e) =>
                            pot(i, { ...p, [k]: e.target.value })
                          }
                        />
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      <Tap
                        selected={p.eligible === null}
                        onClick={() => pot(i, { ...p, eligible: null })}
                      >
                        Eligibility unknown
                      </Tap>
                      {draft.seats.map((s) => (
                        <Tap
                          key={s.index}
                          selected={p.eligible?.includes(s.index) ?? false}
                          onClick={() =>
                            pot(i, {
                              ...p,
                              eligible: p.eligible?.includes(s.index)
                                ? p.eligible.filter((x) => x !== s.index)
                                : [...(p.eligible ?? []), s.index],
                            })
                          }
                        >
                          Seat {s.index}
                        </Tap>
                      ))}
                    </div>
                    {p.awards.map((a, j) => {
                      const updateAward = (v: typeof a) =>
                        pot(i, {
                          ...p,
                          awards: p.awards.map((x, k) => (k === j ? v : x)),
                        });
                      return (
                        <div
                          key={j}
                          className="grid grid-cols-2 items-end gap-2 sm:grid-cols-4"
                        >
                          <Select
                            label="Recipient"
                            value={a.seat}
                            onChange={(e) =>
                              updateAward({
                                ...a,
                                seat: Number(e.target.value),
                              })
                            }
                          >
                            {options("Choose seat")}
                          </Select>
                          <Select
                            label="Award runout"
                            value={a.runout}
                            onChange={(e) =>
                              updateAward({
                                ...a,
                                runout: Number(e.target.value),
                              })
                            }
                          >
                            <option value={0}>Whole pot</option>
                            {(draft.runouts ?? []).map((_, k) => (
                              <option key={k} value={k + 1}>
                                {k + 1}
                              </option>
                            ))}
                          </Select>
                          <Field
                            numeric
                            label="Award amount"
                            value={a.amount}
                            onChange={(e) =>
                              updateAward({ ...a, amount: e.target.value })
                            }
                          />
                          <Tap
                            onClick={() =>
                              pot(i, {
                                ...p,
                                awards: p.awards.filter((_, k) => k !== j),
                              })
                            }
                          >
                            Remove award
                          </Tap>
                        </div>
                      );
                    })}
                    <Tap
                      disabled={!draft.seats.length}
                      onClick={() =>
                        pot(i, {
                          ...p,
                          awards: [
                            ...p.awards,
                            {
                              seat: draft.seats[0].index,
                              runout: 0,
                              amount: "",
                            },
                          ],
                        })
                      }
                    >
                      Add award
                    </Tap>
                  </section>
                ))}
                <Tap
                  disabled={draft.pots.length >= 10}
                  onClick={() => field("pots", [...draft.pots, freshPot])}
                >
                  Add pot
                </Tap>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={draft.complete}
                    onChange={(e) => field("complete", e.target.checked)}
                  />
                  Complete reconstruction
                </label>
              </Card>
            </details>
          </>
        )}
        {pendingText && (
          <p className="text-sm text-muted-foreground">
            Confirm or discard edits before analysis ·{" "}
            {Object.keys(draft.streetText ?? {})
              .filter(
                (s) =>
                  draft.streetText?.[s as BuilderAction["street"]] !==
                  undefined,
              )
              .join(", ")}
          </p>
        )}
        {lab && (
          <label className="flex items-center gap-2 py-3 text-sm">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            I’m off the table studying completed play or a hypothetical hand.
          </label>
        )}
        {preview && (
          <Card className="space-y-2 p-3" aria-label="Ledger preview">
            <h2 className="font-semibold">Ledger preview</h2>
            <p className="text-sm">
              Reconstructed pot:{" "}
              {amountText(preview.pot, draft.mode === "cash" ? draft.scale : 0)}
            </p>
            {preview.players.map((p) => (
              <p key={p.seat} className="text-sm">
                Seat {p.seat} · remaining{" "}
                {amountText(
                  p.remaining,
                  draft.mode === "cash" ? draft.scale : 0,
                )}{" "}
                · committed{" "}
                {amountText(p.total, draft.mode === "cash" ? draft.scale : 0)}
                {p.folded ? " · folded" : p.allIn ? " · all-in" : ""}
              </p>
            ))}
            {preview.issues.map((i, j) => (
              <p key={j} className="text-sm">
                <code>{i.code}</code> · {i.message}
              </p>
            ))}
          </Card>
        )}
        <div
          className={
            (lab ? "" : "sticky bottom-0 z-10 ") +
            "space-y-2 border-t border-border bg-background/95 pt-2 pb-[max(.5rem,env(safe-area-inset-bottom))]"
          }
        >
          {error && (
            <p
              role="alert"
              className="rounded border border-destructive/50 p-2 text-sm text-destructive"
            >
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="text-sm text-primary">
              {notice}
            </p>
          )}
          <div
            className={
              lab
                ? "grid grid-cols-[auto_minmax(0,1fr)_auto] items-end gap-1 sm:max-w-lg"
                : "flex flex-wrap gap-2"
            }
          >
            <Tap
              disabled={!snapshots.length || busy}
              onClick={() => {
                setEdit(null);
                setEntry(freshAction);
                const prior = snapshots.at(-1)!;
                if (lab && !manual)
                  setStreet(
                    bettingStreets.findLast(
                      (s) => prior.streetText?.[s] !== undefined,
                    ) ??
                      bettingStreets.findLast((s) =>
                        prior.actions.some((a) => a.street === s),
                      ) ??
                      "preflop",
                  );
                persist(prior);
                setSnapshots((s) => s.slice(0, -1));
              }}
            >
              Undo
            </Tap>
            {lab ? (
              <>
                <Checkpoint
                  draft={draft}
                  value={checkpoint}
                  change={setCheckpoint}
                />
                <Tap
                  className={primary}
                  disabled={!confirmed || busy || pendingText}
                  onClick={() => void analyse()}
                >
                  Analyse Hand
                </Tap>
              </>
            ) : (
              <>
                <Tap disabled={busy} onClick={() => void submit("preview")}>
                  Preview ledger
                </Tap>
                <Tap
                  className={primary + " flex-1"}
                  disabled={busy}
                  onClick={() => void submit("build")}
                >
                  Save reconstruction
                </Tap>
              </>
            )}
          </div>
        </div>
      </fieldset>
    </div>
  );
}
