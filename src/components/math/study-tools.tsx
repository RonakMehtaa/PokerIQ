"use client";
import { useState } from "react";
import {
  potOdds,
  stackToPot,
  hypothetical,
  type OutcomeBranch,
} from "@/domain/poker/math/decision";
import { fraction, type Fraction } from "@/domain/poker/statistics/model";
import { decimal } from "@/application/poker/statistics/format";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";

const field =
  "min-h-11 w-full rounded border border-border bg-background px-2 text-base";
export function exactDecimal(value: string, scale: number) {
  if (!/^(?:\d{1,14})(?:\.\d{1,6})?$/.test(value)) return null;
  const [whole, part = ""] = value.split(".");
  if (part.length > scale) return null;
  return (
    BigInt(whole) * 10n ** BigInt(scale) +
    BigInt(part.padEnd(scale, "0") || "0")
  );
}
export const percent = (ratio: Fraction | null) =>
  ratio === null ? "Unavailable" : decimal(ratio, 4, 100n) + "%";
export const ratioText = (ratio: Fraction | null) =>
  ratio === null ? "Unavailable" : decimal(ratio, 4);

function NumberField({
  name,
  title,
  value,
  onChange,
}: {
  name?: string;
  title: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="grid min-w-0 gap-1 text-sm">
      {title}
      <input
        className={field}
        name={name}
        inputMode="decimal"
        value={value}
        maxLength={22}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
type BranchForm = {
  label: string;
  chance: string;
  share: string;
  opponent: string;
  deductions: string;
};
const branch = (i: number): BranchForm => ({
  label: "Outcome " + (i + 1),
  chance: "",
  share: "",
  opponent: "0",
  deductions: "0",
});

export function HistoricalStudyTools() {
  const [scale, setScale] = useState(2);
  const [pot, setPot] = useState("");
  const [call, setCall] = useState("");
  const [stack, setStack] = useState("");
  const [risk, setRisk] = useState("");
  const [branches, setBranches] = useState<BranchForm[]>([branch(0)]);
  const [requested, setRequested] = useState(false);
  const amount = (v: string) => exactDecimal(v, scale);
  const p = amount(pot),
    c = amount(call),
    s = amount(stack),
    r = amount(risk);
  const odds = p !== null && c !== null ? potOdds(p, c) : null;
  const spr = p !== null && s !== null ? stackToPot(s, p) : null;
  const scenarios = branches.flatMap((b) => {
    const prob = exactDecimal(b.chance, 6),
      share = exactDecimal(b.share, 6),
      opponent = amount(b.opponent),
      deductions = amount(b.deductions);
    return prob === null ||
      share === null ||
      opponent === null ||
      deductions === null
      ? []
      : [
          {
            label: b.label,
            probability: fraction(prob, 100_000_000n),
            share: fraction(share, 100_000_000n),
            opponent,
            deductions,
          } satisfies OutcomeBranch,
        ];
  });
  const ev =
    requested &&
    p !== null &&
    r !== null &&
    scenarios.length === branches.length
      ? hypothetical(p, r, scenarios)
      : null;
  return (
    <div className="space-y-3" aria-label="Independent mathematical study">
      <Card className="space-y-3 p-3">
        <h2 className="font-semibold">Pot odds and stack-to-pot ratio</h2>
        <p className="text-sm text-muted-foreground">
          Enter values in a common currency or in chips. Use the pot you can
          contest and the actual capped call.
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <label className="grid min-w-0 gap-1 text-sm">
            Amount units
            <select
              className={field}
              value={scale}
              onChange={(e) => setScale(Number(e.target.value))}
            >
              <option value={2}>Currency · 2 decimals</option>
              <option value={0}>Whole chips or currency</option>
            </select>
          </label>
          <NumberField
            title="Eligible pot before call"
            value={pot}
            onChange={setPot}
          />
          <NumberField
            title="Actual call amount"
            value={call}
            onChange={setCall}
          />
          <NumberField
            title="Effective remaining stack"
            value={stack}
            onChange={setStack}
          />
        </div>
        <dl className="grid gap-1 text-sm sm:grid-cols-[auto_1fr]">
          <dt>Eligible pot after call</dt>
          <dd>
            {odds
              ? decimal(fraction(odds.after, 1n), scale, 1n, scale)
              : "Unavailable"}
          </dd>
          <dt>Pot odds</dt>
          <dd>
            {odds?.odds
              ? ratioText(odds.odds) + " to 1"
              : odds?.call === 0n
                ? "Free decision"
                : "Unavailable"}
          </dd>
          <dt>Required equity</dt>
          <dd>{percent(odds?.required ?? null)}</dd>
          <dt>SPR</dt>
          <dd>{ratioText(spr)}</dd>
        </dl>
        <p className="text-xs text-muted-foreground">
          Required equity divides the call by the eligible pot after calling.
          SPR divides the effective remaining stack by the eligible pot before
          calling.
        </p>
      </Card>
      <Card className="space-y-3 p-3">
        <h2 className="font-semibold">Explicit hypothetical EV</h2>
        <p className="text-sm text-muted-foreground">
          Use the eligible pot entered above. Define mutually exclusive outcomes
          with probabilities totaling 100%. Each outcome specifies additional
          opponent money, deductions and your fractional share.
        </p>
        <NumberField
          title="Incremental amount risked"
          value={risk}
          onChange={setRisk}
        />
        {branches.map((b, i) => {
          const update = (key: keyof BranchForm, value: string) =>
            setBranches(
              branches.map((current, j) =>
                i === j ? { ...current, [key]: value } : current,
              ),
            );
          return (
            <fieldset
              key={i}
              className="grid min-w-0 grid-cols-2 gap-2 rounded border border-border p-2 sm:grid-cols-5"
            >
              <legend className="px-1 text-sm font-medium">
                Branch {i + 1}
              </legend>
              <label className="grid min-w-0 gap-1 text-sm">
                Outcome label
                <input
                  className={field}
                  maxLength={50}
                  value={b.label}
                  onChange={(e) => update("label", e.target.value)}
                />
              </label>
              <NumberField
                title="Probability (%)"
                value={b.chance}
                onChange={(v) => update("chance", v)}
              />
              <NumberField
                title="Expected pot share (%)"
                value={b.share}
                onChange={(v) => update("share", v)}
              />
              <NumberField
                title="Extra opponent contributions"
                value={b.opponent}
                onChange={(v) => update("opponent", v)}
              />
              <NumberField
                title="Known deductions"
                value={b.deductions}
                onChange={(v) => update("deductions", v)}
              />
            </fieldset>
          );
        })}
        <div className="flex flex-wrap gap-2">
          {branches.length < 12 && (
            <button
              type="button"
              className={buttonVariants("outline", "min-h-11")}
              onClick={() =>
                setBranches([...branches, branch(branches.length)])
              }
            >
              Add outcome
            </button>
          )}
          {branches.length > 1 && (
            <button
              type="button"
              className={buttonVariants("outline", "min-h-11")}
              onClick={() => setBranches(branches.slice(0, -1))}
            >
              Remove last outcome
            </button>
          )}
          <button
            type="button"
            className={buttonVariants("default", "min-h-11")}
            onClick={() => setRequested(true)}
          >
            Calculate scenario EV
          </button>
        </div>
        <div aria-live="polite">
          {requested &&
            (ev ? (
              <>
                <p className="font-medium">
                  Incremental expected value{" "}
                  {decimal(ev.expected, scale, 1n, scale)}
                </p>
                <ul className="text-sm">
                  {ev.weighted.map((value, i) => (
                    <li key={i}>
                      {scenarios[i].label} · weighted value{" "}
                      {decimal(value, scale, 1n, scale)}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p role="alert" className="text-sm">
                Check the pot, risk, distinct outcome labels, available shares,
                deductions and probabilities totaling exactly 100%.
              </p>
            ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Each branch multiplies its probability by the expected share of the
          pot after contributions and deductions, less the amount risked.
          Folding has zero incremental value at this decision point.
        </p>
      </Card>
    </div>
  );
}
