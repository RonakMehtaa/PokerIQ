"use client";
import { useEffect, useRef, useState } from "react";
import { ranks, suits, type Card } from "@/domain/poker/hand";
import {
  liveActions,
  minor,
  livePositions,
  liveStreets,
  liveTags,
  positionLabel,
  type LiveAction,
  type LiveDraft,
  type LiveStreet,
  type LiveSettings,
} from "@/application/poker/live/model";
import {
  liveActorLabel,
  recordedCallDifference,
  unnamedOpponents,
  wagerShortcuts,
} from "@/application/poker/live/actions";
import { Card as Panel } from "@/components/ui/card";
import { Field, Notes, Select, Tap, primary } from "./controls";

const suitNames = { s: "Spades", h: "Hearts", d: "Diamonds", c: "Clubs" };
const suitSymbols = { s: "♠", h: "♥", d: "♦", c: "♣" };
const actionLabel = (action: string) =>
  action === "all_in"
    ? "All-in"
    : action.charAt(0).toUpperCase() + action.slice(1);
const textCard = (card: Card) =>
  card[0] + suitSymbols[card[1] as keyof typeof suitSymbols];

export function CardPicker({
  title,
  cards,
  known,
  onChange,
  labels,
}: {
  title: string;
  cards: (Card | null)[];
  known: (Card | null)[];
  onChange: (cards: (Card | null)[]) => void;
  labels: string[];
}) {
  const [slot, setSlot] = useState<number | null>(null);
  const [rank, setRank] = useState<(typeof ranks)[number] | null>(null);
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">{title}</h3>
      <div className="flex flex-wrap gap-1.5">
        {cards.map((card, i) => (
          <Tap
            key={i}
            selected={slot === i}
            aria-label={labels[i] + (card ? " " + textCard(card) : " unknown")}
            onClick={() => {
              setSlot(slot === i ? null : i);
              setRank(null);
            }}
            className={
              card && (card[1] === "h" || card[1] === "d")
                ? "text-red-600 dark:text-red-400"
                : ""
            }
          >
            {card ? textCard(card) : labels[i]}
          </Tap>
        ))}
      </div>
      {slot !== null && (
        <div className="rounded-md border border-border p-2">
          <div className="grid grid-cols-5 gap-1 sm:grid-cols-7">
            {[...ranks].reverse().map((r) => (
              <Tap key={r} selected={rank === r} onClick={() => setRank(r)}>
                {r}
              </Tap>
            ))}
          </div>
          {rank && (
            <div className="mt-2 flex flex-wrap gap-1">
              {suits.map((s) => {
                const card: Card = `${rank}${s}`;
                return (
                  <Tap
                    key={s}
                    aria-label={suitNames[s]}
                    disabled={known.includes(card) && cards[slot] !== card}
                    onClick={() => {
                      const next = [...cards];
                      next[slot] = card;
                      onChange(next);
                      setRank(null);
                      const following = next.findIndex(
                        (value, i) => i > slot && value === null,
                      );
                      setSlot(following < 0 ? null : following);
                    }}
                  >
                    {suitSymbols[s]}
                  </Tap>
                );
              })}
            </div>
          )}
          {cards[slot] && (
            <Tap
              className="mt-2"
              onClick={() => {
                const next = [...cards];
                next[slot] = null;
                onChange(next);
                setSlot(null);
              }}
            >
              Remove card
            </Tap>
          )}
        </div>
      )}
    </div>
  );
}

export function Logger({
  draft,
  change,
  defaults,
  mode,
  busy,
  recent,
  recentStacks,
  save,
  cancel,
  editing,
}: {
  draft: LiveDraft;
  change: (next: LiveDraft) => void;
  defaults: LiveSettings;
  mode: "cash" | "tournament";
  busy: boolean;
  recent: string[];
  recentStacks: { value: string; unit: LiveDraft["stackUnit"] }[];
  save: (next: boolean, incomplete: boolean) => void;
  cancel: () => void;
  editing: boolean;
}) {
  const [street, setStreet] = useState<LiveStreet>(
    draft.actions.at(-1)?.street ?? "preflop",
  );
  const [actor, setActor] = useState("hero");
  const [pending, setPending] = useState<{
    kind: LiveAction["kind"];
    amount: string;
    raiseTo: boolean;
    index: number | null;
    custom: boolean;
  } | null>(null);
  const [undo, remember] = useState<LiveAction[] | null>(null);
  const [warning, setWarning] = useState("");
  const timeline = useRef<HTMLOListElement>(null);
  const [tag, setTag] = useState("");
  const [loss, setLoss] = useState(draft.net.startsWith("-"));
  const stackShortcuts = [
    ...new Set(
      recentStacks
        .filter((s) => s.unit === draft.stackUnit)
        .map((s) => s.value),
    ),
  ].slice(0, 4);
  function reportNet(value: string, negative: boolean) {
    const magnitude = value.replace(/^-/, "");
    write("net", negative && magnitude ? "-" + magnitude : magnitude);
  }
  const positions = livePositions(defaults.capacity);
  function write<K extends keyof LiveDraft>(key: K, value: LiveDraft[K]) {
    change({ ...draft, [key]: value });
  }
  const scale = mode === "cash" ? defaults.scale : 0;
  const anonymous = unnamedOpponents(defaults.capacity);
  const tracked = [
    ...new Set(draft.actions.map((a) => a.actor).filter((a) => a !== "hero")),
  ];
  const knownOpponents = tracked.length ? tracked : [anonymous[0]];
  const availableActors = ["hero", ...new Set([...knownOpponents, actor])];
  const additionalActor =
    availableActors.length < defaults.capacity
      ? anonymous.find((a) => !availableActors.includes(a))
      : undefined;
  const streetActions = draft.actions
    .map((a, index) => ({ a, index }))
    .filter(({ a }) => a.street === street);
  const nextStreet = liveStreets[liveStreets.indexOf(street) + 1];
  const suggestion = recordedCallDifference(
    draft.actions,
    street,
    actor,
    scale,
  );
  const shortcuts = wagerShortcuts(defaults.big, scale, [
    ...draft.actions.map((a) => a.amount).reverse(),
    ...recent,
  ]);
  useEffect(() => {
    if (timeline.current)
      timeline.current.scrollTop = timeline.current.scrollHeight;
  }, [streetActions.length, street]);

  function moneyLabel(value: string) {
    if (mode === "tournament") return value + " chips";
    return ["CAD", "USD", "AUD"].includes(defaults.currency)
      ? "$" + value
      : defaults.currency + " " + value;
  }
  function nameAction(kind: LiveAction["kind"], raiseTo: boolean) {
    if (kind === "raise") return raiseTo ? "Raise to" : "Raise by";
    return kind === "all_in" && raiseTo ? "All-in to" : actionLabel(kind);
  }
  function open(kind: LiveAction["kind"], suggested = "") {
    setWarning("");
    setPending({
      kind,
      amount: suggested,
      raiseTo: kind === "raise",
      index: pending?.index ?? null,
      custom: Boolean(suggested),
    });
  }
  function choose(kind: LiveAction["kind"]) {
    const entry = {
      kind,
      raiseTo: kind === "raise",
      index: pending?.index ?? null,
    };
    if (kind === "fold" || kind === "check") commit(entry, "");
    else if (kind === "call" && suggestion) commit(entry, suggestion);
    else open(kind);
  }
  function commit(
    entry: { kind: LiveAction["kind"]; raiseTo: boolean; index: number | null },
    amount: string,
  ) {
    const value = amount.trim();
    try {
      if (value && (minor(value, scale) ?? 0n) <= 0n) throw new RangeError();
    } catch {
      setWarning(
        "Enter a positive amount in the session unit, or choose Unknown amount.",
      );
      return;
    }
    const actions = [...draft.actions];
    if (entry.index === null && actions.length >= 100) {
      setWarning("This quick log has reached its 100-action limit.");
      return;
    }
    const action = {
      street,
      actor,
      kind: entry.kind,
      amount: value,
      raiseTo: entry.raiseTo,
    };
    if (entry.index === null) actions.push(action);
    else actions.splice(entry.index, 1, action);
    actions.sort(
      (a, b) => liveStreets.indexOf(a.street) - liveStreets.indexOf(b.street),
    );
    remember(draft.actions);
    write("actions", actions);
    setPending(null);
    setWarning("");
    if (entry.index === null) {
      const opponents = [
        ...new Set(actions.map((a) => a.actor).filter((a) => a !== "hero")),
      ];
      if (opponents.length <= 1 && actor !== "unknown")
        setActor(actor === "hero" ? (opponents[0] ?? anonymous[0]) : "hero");
    }
  }
  function saveHand(next: boolean, incomplete: boolean) {
    if (pending) {
      setWarning(
        "An action has not been added. Add or cancel it before saving the entire hand.",
      );
      return;
    }
    setWarning("");
    save(next, incomplete);
  }
  return (
    <div className="min-w-0 space-y-3">
      <Panel className="space-y-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">
              {editing ? "Edit recorded hand" : "Log completed hand"}
            </h2>
            <p className="text-xs text-muted-foreground">
              {defaults.venue} · {defaults.small}/{defaults.big} ·{" "}
              {defaults.capacity} seats
            </p>
          </div>
          <Tap onClick={cancel}>Back</Tap>
        </div>
        <div>
          <h3 className="mb-1 text-sm font-medium">Hero position</h3>
          <div className="flex flex-wrap gap-1.5">
            {["" as const, ...positions].map((p) => (
              <Tap
                key={p}
                selected={draft.position === p}
                disabled={draft.actions.some((a) => a.actor === p)}
                onClick={() => {
                  if (actor === p) setActor("hero");
                  write("position", p);
                }}
              >
                {p ? positionLabel(p) : "Unknown"}
              </Tap>
            ))}
          </div>
        </div>
        <CardPicker
          title="Hole cards"
          labels={["Card 1", "Card 2"]}
          cards={draft.hole}
          known={[...draft.hole, ...draft.board]}
          onChange={(v) => write("hole", v)}
        />
      </Panel>
      <Panel className="space-y-3 p-3 sm:p-4">
        <div role="group" aria-label="Street" className="flex flex-wrap gap-1">
          {liveStreets.map((s) => (
            <Tap
              key={s}
              selected={street === s}
              onClick={() => {
                if (!pending) {
                  setStreet(s);
                  setWarning("");
                } else
                  setWarning(
                    "Add or cancel the action before switching streets.",
                  );
              }}
            >
              {actionLabel(s)}
            </Tap>
          ))}
        </div>
        <h3 className="text-sm font-semibold">{actionLabel(street)} actions</h3>
        {streetActions.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Add the first action below.
          </p>
        ) : (
          <ol
            ref={timeline}
            aria-label={actionLabel(street) + " timeline"}
            className="max-h-60 divide-y divide-border overflow-y-auto"
          >
            {streetActions.map(({ a, index }, i) => (
              <li
                key={index}
                className="flex min-w-0 flex-wrap items-center gap-1 py-1 text-sm"
              >
                <span className="min-w-0 flex-1 break-words">
                  {i + 1}. {liveActorLabel(a.actor)} —{" "}
                  {nameAction(a.kind, a.raiseTo)}
                  {a.amount
                    ? " " + moneyLabel(a.amount)
                    : a.kind !== "fold" && a.kind !== "check"
                      ? " · amount unknown"
                      : ""}
                </span>
                <Tap
                  aria-label={`Edit action ${i + 1}`}
                  onClick={() => {
                    setActor(a.actor);
                    setPending({
                      kind: a.kind,
                      amount: a.amount,
                      raiseTo: a.raiseTo,
                      index,
                      custom: Boolean(a.amount),
                    });
                    setWarning("");
                  }}
                >
                  Edit
                </Tap>
                <Tap
                  aria-label={`Remove action ${i + 1}`}
                  onClick={() => {
                    remember(draft.actions);
                    write(
                      "actions",
                      draft.actions.filter((_, j) => j !== index),
                    );
                    setPending(null);
                    setWarning("");
                  }}
                >
                  Remove
                </Tap>
              </li>
            ))}
          </ol>
        )}
        <div className="space-y-2 border-t border-border pt-3">
          <div className="flex flex-wrap gap-1" role="group" aria-label="Actor">
            {availableActors.map((a) => (
              <Tap key={a} selected={actor === a} onClick={() => setActor(a)}>
                {liveActorLabel(a)}
              </Tap>
            ))}
            {additionalActor && (
              <Tap
                onClick={() => {
                  setActor(additionalActor);
                }}
              >
                + Opponent
              </Tap>
            )}
          </div>
          <details>
            <summary className="min-h-11 cursor-pointer py-3 text-sm">
              Opponent position (optional)
            </summary>
            <div className="flex flex-wrap gap-1">
              {[
                ...positions.filter((p) => p !== draft.position),
                "unknown",
              ].map((a) => (
                <Tap key={a} selected={actor === a} onClick={() => setActor(a)}>
                  {liveActorLabel(a)}
                </Tap>
              ))}
            </div>
          </details>
          <div
            className="grid grid-cols-3 gap-1.5"
            role="group"
            aria-label="Add an action"
          >
            {liveActions.map((kind) => (
              <Tap
                key={kind}
                selected={pending?.kind === kind || undefined}
                onClick={() => choose(kind)}
              >
                {kind === "call" && suggestion
                  ? "Call " + moneyLabel(suggestion)
                  : nameAction(kind, kind === "raise")}
              </Tap>
            ))}
          </div>
          {suggestion && (
            <div className="flex flex-wrap items-center gap-2">
              <Tap onClick={() => open("call", suggestion)}>Call amount</Tap>
              <p className="flex-1 text-xs text-muted-foreground">
                Suggested from recorded amounts. Choose Call amount to override.
              </p>
            </div>
          )}
          {pending && (
            <div
              className="space-y-2 rounded-md border border-primary/40 bg-primary/5 p-2"
              aria-label="Action being entered"
            >
              <p className="text-sm font-medium">
                {pending.index === null ? "Adding" : "Editing"} ·{" "}
                {liveActorLabel(actor)} ·{" "}
                {nameAction(pending.kind, pending.raiseTo)}
              </p>
              {pending.kind === "all_in" && (
                <div className="flex flex-wrap gap-1">
                  <Tap
                    selected={!pending.raiseTo}
                    onClick={() => setPending({ ...pending, raiseTo: false })}
                  >
                    Contribution
                  </Tap>
                  <Tap
                    selected={pending.raiseTo}
                    onClick={() => setPending({ ...pending, raiseTo: true })}
                  >
                    Raise-to total
                  </Tap>
                </div>
              )}
              {pending.kind !== "fold" && pending.kind !== "check" && (
                <>
                  <div
                    className="flex flex-wrap gap-1"
                    aria-label="Amount shortcuts"
                  >
                    {shortcuts.fixed.map((value) => (
                      <Tap key={value} onClick={() => commit(pending, value)}>
                        {moneyLabel(value)}
                      </Tap>
                    ))}
                  </div>
                  {shortcuts.extra.length > 0 && (
                    <details>
                      <summary className="min-h-11 cursor-pointer py-3 text-sm">
                        More amounts
                      </summary>
                      <div className="flex flex-wrap gap-1">
                        {shortcuts.extra.map((value) => (
                          <Tap
                            key={value}
                            onClick={() => commit(pending, value)}
                          >
                            {moneyLabel(value)}
                          </Tap>
                        ))}
                      </div>
                    </details>
                  )}
                  <div className="flex flex-wrap gap-1">
                    {!pending.custom && (
                      <Tap
                        onClick={() => setPending({ ...pending, custom: true })}
                      >
                        Custom amount
                      </Tap>
                    )}
                    <Tap onClick={() => commit(pending, "")}>
                      Unknown amount
                    </Tap>
                  </div>
                  {pending.custom && (
                    <Field
                      numeric
                      label={
                        pending.raiseTo
                          ? "Raise-to amount"
                          : "Additional amount"
                      }
                      value={pending.amount}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") event.preventDefault();
                      }}
                      onChange={(event) =>
                        setPending({ ...pending, amount: event.target.value })
                      }
                    />
                  )}
                </>
              )}
              <div className="flex flex-wrap gap-1">
                {(pending.custom ||
                  pending.kind === "fold" ||
                  pending.kind === "check") && (
                  <Tap
                    className={primary}
                    onClick={() => commit(pending, pending.amount)}
                  >
                    {pending.index === null ? "Add action" : "Update action"}
                  </Tap>
                )}
                <Tap
                  onClick={() => {
                    setPending(null);
                    setWarning("");
                  }}
                >
                  Cancel action
                </Tap>
              </div>
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-1">
          <Tap
            disabled={!undo || Boolean(pending)}
            onClick={() => {
              if (undo) {
                write("actions", undo);
                remember(null);
              }
            }}
          >
            Undo last action change
          </Tap>
          {nextStreet && (
            <Tap
              disabled={Boolean(pending)}
              onClick={() => setStreet(nextStreet)}
            >
              Next street
            </Tap>
          )}
        </div>
      </Panel>
      <Panel className="space-y-1 p-3 sm:p-4">
        <div>
          <h3 className="mb-1 text-sm font-medium">Result</h3>
          <div className="flex flex-wrap gap-1.5">
            {(["won", "lost", "split", "unknown"] as const).map((r) => (
              <Tap
                key={r}
                selected={draft.result === r}
                onClick={() => write("result", r)}
              >
                {actionLabel(r)}
              </Tap>
            ))}
          </div>
        </div>
        <details>
          <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">
            Board cards
          </summary>
          <CardPicker
            title="Community cards"
            labels={["Flop 1", "Flop 2", "Flop 3", "Turn", "River"]}
            cards={draft.board}
            known={[...draft.hole, ...draft.board]}
            onChange={(v) => write("board", v)}
          />
        </details>
        <details>
          <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">
            Stack, net result, notes and tags
          </summary>
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <Field
                numeric
                label="Effective stack"
                value={draft.stack}
                onChange={(e) => write("stack", e.target.value)}
              />
              <Select
                label="Stack unit"
                value={draft.stackUnit}
                onChange={(e) =>
                  write("stackUnit", e.target.value === "bb" ? "bb" : "amount")
                }
              >
                <option value="amount">
                  {mode === "cash" ? defaults.currency : "Chips"}
                </option>
                <option value="bb">Big blinds</option>
              </Select>
            </div>
            {stackShortcuts.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {stackShortcuts.map((v) => (
                  <Tap key={v} onClick={() => write("stack", v)}>
                    {v}
                  </Tap>
                ))}
              </div>
            )}
            <div className="flex items-end gap-2">
              <Field
                numeric
                label="Reported net result (optional)"
                placeholder="e.g. 25"
                value={draft.net.replace(/^-/, "")}
                onChange={(e) => reportNet(e.target.value, loss)}
              />
              <Tap
                selected={loss}
                onClick={() => {
                  setLoss(!loss);
                  reportNet(draft.net, !loss);
                }}
              >
                Loss
              </Tap>
            </div>
            <Notes value={draft.notes} onChange={(v) => write("notes", v)} />
            <div className="flex flex-wrap gap-1">
              {[...new Set([...liveTags, ...draft.tags])].map((t) => (
                <Tap
                  key={t}
                  selected={draft.tags.includes(t)}
                  onClick={() =>
                    write(
                      "tags",
                      draft.tags.includes(t)
                        ? draft.tags.filter((x) => x !== t)
                        : [...draft.tags, t],
                    )
                  }
                >
                  {t}
                </Tap>
              ))}
            </div>
            <div className="flex items-end gap-2">
              <Field
                label="Custom tag"
                value={tag}
                maxLength={32}
                onChange={(e) => setTag(e.target.value)}
              />
              <Tap
                disabled={!tag.trim() || draft.tags.length >= 16}
                onClick={() => {
                  write("tags", [...new Set([...draft.tags, tag.trim()])]);
                  setTag("");
                }}
              >
                Add
              </Tap>
            </div>
          </div>
        </details>
      </Panel>
      <div className="sticky bottom-0 z-10 space-y-1 border-t border-border bg-background/95 pt-2 pb-[max(.5rem,env(safe-area-inset-bottom))]">
        {warning && (
          <p
            role="alert"
            className="rounded border border-destructive/40 p-2 text-sm text-destructive"
          >
            {warning}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Tap
            disabled={busy}
            className={primary}
            onClick={() => saveHand(false, false)}
          >
            {editing ? "Save hand changes" : "Save entire hand"}
          </Tap>
          <Tap disabled={busy} onClick={() => saveHand(!editing, editing)}>
            {editing ? "Save incomplete hand" : "Save hand and start next"}
          </Tap>
        </div>
        {!editing && (
          <Tap
            className="w-full border-transparent bg-transparent"
            disabled={busy}
            onClick={() => saveHand(false, true)}
          >
            Save incomplete hand
          </Tap>
        )}
      </div>
    </div>
  );
}
