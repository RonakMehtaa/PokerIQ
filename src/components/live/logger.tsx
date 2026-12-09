"use client";
import { useState } from "react";
import { ranks, suits, type Card } from "@/domain/poker/hand";
import {
  liveActions,
  livePositions,
  liveStreets,
  liveTags,
  positionLabel,
  type LiveAction,
  type LiveDraft,
  type LiveStreet,
  type LiveSettings,
} from "@/application/poker/live/model";
import { Card as Panel } from "@/components/ui/card";
import { Field, Notes, Select, Tap, primary } from "./controls";

const suitNames = { s: "Spades", h: "Hearts", d: "Diamonds", c: "Clubs" };
const suitSymbols = { s: "♠", h: "♥", d: "♦", c: "♣" };
const actorLabel = (actor: string) =>
  actor === "hero"
    ? "Hero"
    : actor === "unknown"
      ? "Unknown opponent"
      : positionLabel(actor);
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
  const [street, setStreet] = useState<LiveStreet>("preflop");
  const [actor, setActor] = useState("hero");
  const [amount, setAmount] = useState("");
  const [raiseTo, setRaiseTo] = useState(true);
  const [editingAction, setEditingAction] = useState<number | null>(null);
  const [removed, setRemoved] = useState<{
    index: number;
    action: LiveAction;
  } | null>(null);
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
  function add(kind: LiveAction["kind"]) {
    const actions = [...draft.actions];
    const action = { street, actor, kind, amount, raiseTo };
    if (editingAction !== null) actions.splice(editingAction, 1, action);
    else actions.push(action);
    actions.sort(
      (a, b) => liveStreets.indexOf(a.street) - liveStreets.indexOf(b.street),
    );
    write("actions", actions);
    setAmount("");
    setEditingAction(null);
    setRemoved(null);
  }
  function remove(index: number) {
    setRemoved({ index, action: draft.actions[index] });
    write(
      "actions",
      draft.actions.filter((_, i) => i !== index),
    );
    setEditingAction(null);
  }
  const selections = [...new Set([defaults.small, defaults.big, ...recent])]
    .filter(Boolean)
    .slice(0, 6);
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
      </Panel>
      <Panel className="space-y-2 p-3 sm:p-4">
        <h3 className="text-sm font-medium">Key actions</h3>
        <div role="group" aria-label="Street" className="flex flex-wrap gap-1">
          {liveStreets.map((s) => (
            <Tap key={s} selected={street === s} onClick={() => setStreet(s)}>
              {actionLabel(s)}
            </Tap>
          ))}
        </div>
        <Select
          label="Actor"
          value={actor}
          onChange={(e) => setActor(e.target.value)}
        >
          {[
            "hero",
            "unknown",
            ...positions.filter((p) => p !== draft.position),
          ].map((a) => (
            <option key={a} value={a}>
              {actorLabel(a)}
            </option>
          ))}
        </Select>
        <details open={editingAction !== null || undefined}>
          <summary className="py-2 text-sm">Amount and raise options</summary>
          <div className="grid grid-cols-2 gap-2">
            <Field
              numeric
              label="Action amount (optional)"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <Select
              label="Raise amount is"
              value={raiseTo ? "to" : "paid"}
              onChange={(e) => setRaiseTo(e.target.value === "to")}
            >
              <option value="to">Raise to</option>
              <option value="paid">Incremental contribution</option>
            </Select>
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            {selections.map((v) => (
              <Tap key={v} onClick={() => setAmount(v)}>
                {v}
              </Tap>
            ))}
          </div>
        </details>
        {editingAction !== null && (
          <p className="text-sm text-muted-foreground">
            Select an action to apply the edit.
          </p>
        )}
        <div className="grid grid-cols-3 gap-1.5">
          {liveActions.map((a) => (
            <Tap key={a} onClick={() => add(a)}>
              {actionLabel(a)}
            </Tap>
          ))}
        </div>
        {draft.actions.length > 0 && (
          <ol className="divide-y divide-border">
            {draft.actions.map((a, i) => (
              <li
                key={i}
                className="flex flex-wrap items-center gap-1 py-1 text-sm"
              >
                <span className="min-w-0 flex-1">
                  {actionLabel(a.street)} · {actorLabel(a.actor)} ·{" "}
                  {actionLabel(a.kind)}{" "}
                  {a.amount &&
                    (a.raiseTo && (a.kind === "raise" || a.kind === "all_in")
                      ? "to "
                      : "") + a.amount}
                </span>
                <Tap
                  onClick={() => {
                    setStreet(a.street);
                    setActor(a.actor);
                    setAmount(a.amount);
                    setRaiseTo(a.raiseTo);
                    setEditingAction(i);
                  }}
                >
                  Edit
                </Tap>
                <Tap onClick={() => remove(i)}>Delete</Tap>
              </li>
            ))}
          </ol>
        )}
        {(draft.actions.length > 0 || removed) && (
          <Tap
            onClick={() => {
              if (!removed) {
                remove(draft.actions.length - 1);
                return;
              }
              const actions = [...draft.actions];
              actions.splice(removed.index, 0, removed.action);
              write("actions", actions);
              setRemoved(null);
            }}
          >
            {removed ? "Undo removal" : "Undo last action"}
          </Tap>
        )}
      </Panel>
      <Panel className="space-y-1 p-3 sm:p-4">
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
      <div className="sticky bottom-0 z-10 grid grid-cols-2 gap-2 border-t border-border bg-background/95 pt-2 pb-[max(.5rem,env(safe-area-inset-bottom))]">
        <Tap disabled={busy} onClick={() => save(false, true)}>
          Save incomplete
        </Tap>
        <Tap
          className={primary}
          disabled={busy}
          onClick={() => save(!editing, false)}
        >
          {busy ? "Saving…" : editing ? "Save changes" : "Save & next"}
        </Tap>
      </div>
    </div>
  );
}
