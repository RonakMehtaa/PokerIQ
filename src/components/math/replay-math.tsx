"use client";
import { useMemo, useState } from "react";
import type { ReplayInput, buildReplay } from "@/domain/poker/replay";
import {
  decisionState,
  streetSPR,
  callValue,
} from "@/domain/poker/math/decision";
import { bettingLock } from "@/domain/poker/math/adjustment";
import { fraction } from "@/domain/poker/statistics/model";
import { EquityCalculator } from "@/components/equity/calculator";
import type { EquityResult } from "@/domain/poker/equity/calculate";
import type { AdjustmentRepository } from "@/data/supabase/adjustment-repository";
import { amountText } from "@/components/library/display";
import { decimal } from "@/application/poker/statistics/format";
import { labels, microMoney } from "@/application/poker/math/report";
import { exactDecimal, percent, ratioText } from "./study-tools";
import { Card } from "@/components/ui/card";
export type StoredAdjustment = Awaited<
  ReturnType<AdjustmentRepository["revision"]>
>;

export function ReplayMath({
  input,
  sequence,
  full,
  names,
  replay,
  stored,
}: {
  input: ReplayInput;
  sequence: number | null;
  full: boolean;
  names: Record<number, string>;
  replay: ReturnType<typeof buildReplay>;
  stored: StoredAdjustment;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="rounded-xl border border-border bg-card p-3"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="min-h-11 cursor-pointer py-2 font-semibold">
        Mathematical study
      </summary>
      {open && (
        <MathDetails
          key={(sequence ?? "end") + (full ? "full" : "recorded")}
          input={input}
          sequence={sequence}
          full={full}
          names={names}
          replay={replay}
          stored={stored}
        />
      )}
    </details>
  );
}

function MathDetails({
  input,
  sequence,
  full,
  names,
  replay,
  stored,
}: {
  input: ReplayInput;
  sequence: number | null;
  full: boolean;
  names: Record<number, string>;
  replay: ReturnType<typeof buildReplay>;
  stored: StoredAdjustment;
}) {
  const decision = useMemo(
    () =>
      sequence === null ? null : decisionState(input, sequence, full, replay),
    [input, sequence, full, replay],
  );
  const spr = useMemo(() => streetSPR(input, replay), [input, replay]);
  const lock = useMemo(() => bettingLock(input), [input]);
  const [loadEquity, setLoadEquity] = useState(false);
  const [entry, setEntry] = useState("");
  const [computed, setComputed] = useState<EquityResult | null>(null);
  const [includeFees, setIncludeFees] = useState(false);
  const scale = input.hand.unit.kind === "currency" ? input.hand.unit.scale : 0;
  const unit =
    input.hand.unit.kind === "currency"
      ? input.hand.unit.currency + ":" + scale
      : null;
  const amount = (n: string | bigint | null | undefined) =>
    amountText(n, scale);
  const raw = exactDecimal(entry, 6);
  const target =
    decision?.pockets.findIndex((p) => p.seat === decision.actor) ?? -1;
  const sameBoard =
    computed &&
    JSON.stringify(computed.input.board) ===
      JSON.stringify(decision?.board.filter(Boolean));
  const samePockets =
    computed?.input.players.length === decision?.pockets.length;
  const canUseComputed = !!(
    sameBoard &&
    samePockets &&
    target >= 0 &&
    computed?.players[target]
  );
  const equity =
    raw === null
      ? canUseComputed
        ? computed!.players[target].equity
        : null
      : fraction(raw, 100_000_000n);
  const settle = replay.at(replay.end).settled;
  const pot = settle?.pots.length === 1 ? settle.pots[0] : null;
  const rake = settle?.rake ?? pot?.rake,
    fees = settle?.fees ?? pot?.fees;
  const knownDeductions =
    settle?.reconciled &&
    decision?.terminal &&
    decision.potOdds?.after === pot?.gross &&
    rake != null &&
    fees != null
      ? rake + fees
      : null;
  const ev =
    decision?.potOdds && equity && !decision.joinedLayers
      ? callValue(
          decision.potOdds.before,
          decision.potOdds.call,
          equity,
          includeFees ? (knownDeductions ?? 0n) : 0n,
        )
      : null;
  return (
    <div className="space-y-3 text-sm">
      {decision ? (
        <Card className="space-y-2 p-3">
          <h3 className="font-semibold">
            {names[decision.actor]} · {decision.street} · before{" "}
            {decision.recordedAction}
          </h3>
          <dl className="grid grid-cols-[1fr_auto] gap-1">
            <dt>Current total pot</dt>
            <dd>{amount(decision.totalPot)}</dd>
            <dt>Amount already contributed this street</dt>
            <dd>{amount(decision.contributed)}</dd>
            <dt>Remaining stack</dt>
            <dd>{amount(decision.stack)}</dd>
            <dt>Amount to call / capped legal call</dt>
            <dd>
              {amount(decision.amountToCall)} / {amount(decision.call)}
            </dd>
            <dt>Opponent incremental wager / raise-to</dt>
            <dd>
              {amount(decision.opponentIncrement)} /{" "}
              {amount(decision.opponentRaiseTo)}
            </dd>
            <dt>Contested pot before / after call</dt>
            <dd>
              {amount(decision.eligiblePot)} / {amount(decision.potOdds?.after)}
            </dd>
            <dt>Pot odds / required equity</dt>
            <dd>
              {ratioText(decision.potOdds?.odds ?? null)} /{" "}
              {percent(decision.potOdds?.required ?? null)}
            </dd>
          </dl>
          <p className="text-xs text-muted-foreground">
            Evidence {decision.evidence}. This uses the eligible contribution
            cap and the observed decision prefix. Later contributions and folds
            remain outside the calculation.
          </p>
          {decision.joinedLayers && (
            <p>
              Multiple eligibility layers are possible. A single combined
              showdown share is unavailable.
            </p>
          )}
          {decision.effective.map((row) => (
            <p key={row.seat}>
              Against {names[row.seat]} · Effective stack {amount(row.stack)} ·
              SPR {ratioText(row.spr)}
            </p>
          ))}
          <label className="grid gap-1">
            Explicit fractional pot share (%)
            <input
              className="min-h-11 rounded border border-border bg-background px-2"
              inputMode="decimal"
              value={entry}
              maxLength={12}
              onChange={(e) => setEntry(e.target.value)}
              placeholder="Use calculated equity when blank"
            />
          </label>
          {knownDeductions !== null && (
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={includeFees}
                onChange={(e) => setIncludeFees(e.target.checked)}
              />
              Apply {amount(knownDeductions)} in recorded deductions as
              hindsight
            </label>
          )}
          {ev && (
            <div className="space-y-1">
              <p className="font-medium">
                Incremental showdown-only EV{" "}
                {decimal(ev.incremental, scale, 1n, scale)}
              </p>
              <p>
                Gross expected pot share {decimal(ev.gross, scale, 1n, scale)} ·
                fold EV 0
              </p>
              <p className="text-xs text-muted-foreground">
                {decision.terminal
                  ? "Terminal recorded call."
                  : "Simplified scenario assumes no further betting."}{" "}
                {includeFees
                  ? "Uses recorded deductions."
                  : "Excludes deductions."}{" "}
                Earlier contributions are already in the pot.
              </p>
            </div>
          )}
          {equity && (
            <p className="text-xs">
              Pot share {percent(equity)} ·{" "}
              {raw !== null
                ? "Explicit assumption"
                : computed?.method === "simulation"
                  ? "Simulated scenario"
                  : "Exact scenario"}
              {full ? " · hindsight cards" : ""}
            </p>
          )}
          {!canUseComputed && computed && (
            <p className="text-xs">
              To use a calculated share here, keep the board and number of
              contenders from the selected decision.
            </p>
          )}
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={loadEquity}
              onChange={(e) => setLoadEquity(e.target.checked)}
            />
            Open editable equity scenario
          </label>
          {loadEquity && (
            <EquityCalculator
              onResult={setComputed}
              study={{
                board: decision.board,
                players: decision.pockets.map((p) => ({
                  label: names[p.seat] ?? "Seat " + p.seat,
                  cards: p.cards,
                })),
                notice: full
                  ? "Hindsight scenario includes recorded pockets revealed later."
                  : "Recorded perspective. Enter assumptions for missing pockets.",
              }}
            />
          )}
        </Card>
      ) : (
        <p className="text-muted-foreground">
          Select a recorded betting decision to see its before-action state.
        </p>
      )}
      {spr.length > 0 && (
        <Card className="space-y-1 p-3">
          <h3 className="font-semibold">Street-opening SPR</h3>
          {spr.map((entry) => (
            <p key={entry.street}>
              {entry.street} · Pot {amount(entry.pot)} ·{" "}
              {entry.opponents
                .map(
                  (row) =>
                    (names[row.seat] ?? row.seat) + " " + ratioText(row.spr),
                )
                .join(" · ") || "Effective stacks unavailable"}
            </p>
          ))}
          <p className="text-xs text-muted-foreground">
            Measured just after the shared board deal, before the first wager on
            that street.
          </p>
        </Card>
      )}
      <Card className="space-y-1 p-3">
        <h3 className="font-semibold">All-in runout adjustment</h3>
        {stored?.status === "ready" ? (
          <>
            <p>
              {stored.method} · {stored.lock_street} lock at action #
              {stored.lock_sequence} · Distributable pot{" "}
              {amount(stored.distributable)} ·{" "}
              {stored.outcomes?.toLocaleString()} outcomes
            </p>
            {stored.awards.map((a) => (
              <p key={a.seat}>
                {names[a.seat]} · Equity{" "}
                {percent(fraction(BigInt(a.equity_n), BigInt(a.equity_d)))} ·
                Expected {microMoney(a.expected_micro, unit)} · Award{" "}
                {amount(a.award)} · Adjustment {microMoney(a.delta_micro, unit)}
              </p>
            ))}
          </>
        ) : (
          <p>
            {stored?.reason
              ? (labels[stored.reason] ?? stored.reason)
              : lock.status === "ordinary"
                ? "No qualifying all-in observed."
                : lock.status === "excluded"
                  ? (labels[lock.reason] ?? lock.reason)
                  : "Eligible · Run the next calculation batch in All-in variance."}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          Retrospective known-card equity covers only variance after the
          verified betting lock.
        </p>
      </Card>
    </div>
  );
}
