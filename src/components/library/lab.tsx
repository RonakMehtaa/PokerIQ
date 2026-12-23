"use client";
import { useEffect, useState } from "react";
import { Field, Tap, Select } from "@/components/live/controls";
import type {
  BuilderDraft,
  BuilderAction,
} from "@/application/poker/library/model";

export function LabShelf({
  storageKey,
  draft,
  open,
  reset,
}: {
  storageKey: string;
  draft: BuilderDraft;
  open: (draft: BuilderDraft) => void;
  reset: () => void;
}) {
  const [saved, setSaved] = useState<{ name: string; draft: BuilderDraft }[]>(
    [],
  );
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const key = storageKey + ":saved";
  useEffect(() => {
    queueMicrotask(() => {
      try {
        setSaved(JSON.parse(localStorage.getItem(key) ?? "[]"));
      } catch {
        setMessage("Cannot read saved studies.");
      }
    });
  }, [key]);
  function store(rows: typeof saved) {
    try {
      localStorage.setItem(key, JSON.stringify(rows));
      setSaved(rows);
      return true;
    } catch {
      setMessage("Browser storage unavailable. Study was not saved.");
      return false;
    }
  }
  function save(copy: boolean) {
    const title = name.trim() || "Study " + (saved.length + 1);
    if (store([...saved, { name: title, draft }])) {
      setName("");
      if (copy) open(structuredClone(draft));
      setMessage(
        copy
          ? "Original saved. Editing a separate variation."
          : "Saved a snapshot on this browser.",
      );
    }
  }
  return (
    <section className="space-y-2">
      <h1 className="text-3xl font-semibold">Hand Lab</h1>
      <p className="text-sm text-muted-foreground">
        Off-table study only. All entries are assumptions. Drafts and saved
        snapshots stay in this browser, separate from history, statistics and
        finances. Use a private device.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <Field
          label="Study name (optional)"
          value={name}
          maxLength={64}
          onChange={(e) => setName(e.target.value)}
        />
        <Tap onClick={() => save(false)}>Save study hand</Tap>
        <Tap onClick={() => save(true)}>Duplicate</Tap>
        <Tap
          onClick={() => {
            if (confirm("Delete this draft and start over?")) {
              reset();
              setMessage("");
              setName("");
            }
          }}
        >
          Delete draft
        </Tap>
      </div>
      {message && <p className="text-sm">{message}</p>}
      {saved.length > 0 && (
        <details>
          <summary className="cursor-pointer py-2">
            Saved study hands ({saved.length})
          </summary>
          {saved.map((row, i) => (
            <div className="flex items-center gap-2 py-1" key={i}>
              <span className="flex-1 break-all">{row.name}</span>
              <Tap
                onClick={() => {
                  if (confirm("Replace the draft with a copy?")) {
                    open(row.draft);
                    setMessage("Editing a copy.");
                    setName(row.name);
                  }
                }}
              >
                Open copy
              </Tap>
              <Tap
                onClick={() => {
                  if (
                    confirm("Delete saved study?") &&
                    store(saved.filter((_, j) => i !== j))
                  )
                    setMessage("Study deleted.");
                }}
              >
                Delete saved
              </Tap>
            </div>
          ))}
        </details>
      )}
    </section>
  );
}

export function Checkpoint({
  draft,
  value,
  change,
}: {
  draft: BuilderDraft;
  value: string;
  change: (v: string) => void;
}) {
  return (
    <Select
      label="Analyse through"
      value={value}
      onChange={(e) => change(e.target.value)}
    >
      <option value="all">Entire scenario</option>
      {(["preflop", "flop", "turn", "river"] as const).map((street) => (
        <optgroup key={street} label={street}>
          <option value={street}>{street}</option>
          {draft.actions.map((a, i) =>
            a.street === street &&
            a.seat === draft.hero &&
            ["fold", "check", "call", "bet", "raise", "all_in"].includes(
              a.kind,
            ) ? (
              <option key={i} value={"#" + i}>
                Hero {a.kind} · action {i + 1}
              </option>
            ) : null,
          )}
        </optgroup>
      ))}
    </Select>
  );
}

export function posts(d: BuilderDraft) {
  const seats = d.seats.map((s) => s.index).sort((a, b) => a - b);
  const n = seats.length;
  const first = (seats.indexOf(d.button) + (n === 2 ? 0 : 1)) % n;
  function post(
    seat: number,
    kind: BuilderAction["kind"],
    amount: string,
  ): BuilderAction {
    return { seat, street: "preflop", kind, amount, target: "", allIn: false };
  }
  return [
    ...(Number(d.ante) > 0 ? seats.map((s) => post(s, "ante", d.ante)) : []),
    post(seats[first], "small_blind", d.small),
    post(seats[(first + 1) % n], "big_blind", d.big),
  ];
}
