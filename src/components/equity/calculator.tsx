"use client";
import { useEffect, useRef, useState } from "react";
import { type Card } from "@/domain/poker/hand";
import {
  limits,
  type EquityOptions,
  type EquityProgress,
  type EquityResult,
  type Ratio,
} from "@/domain/poker/equity/calculate";
import { parseRange } from "@/domain/poker/equity/range";
import type {
  WorkerReply,
  WorkerRequest,
} from "@/application/poker/equity/worker";
import type { StudyCards } from "@/application/poker/equity/history";
import { CardPicker } from "@/components/ui/card-picker";
import { Card as Panel } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";

type PlayerForm = {
  label: string;
  kind: "known" | "range";
  cards: (Card | null)[];
  range: string;
};
type Completed = {
  result: EquityResult;
  runtimeMs: number;
  startupMs: number;
  labels: string[];
};
const field =
  "min-h-11 w-full min-w-0 rounded-md border border-border bg-background px-2 text-base";
const blank = (i: number): PlayerForm => ({
  label: "Player " + (i + 1),
  kind: "known",
  cards: [null, null],
  range: "",
});
const knownCards = (cards: (Card | null)[]) =>
  cards.filter((card): card is Card => card !== null);
const ratio = (value: Ratio) =>
  Number(value.numerator) / Number(value.denominator);
function percentage(value: Ratio, exact: boolean) {
  return (ratio(value) * 100).toFixed(exact ? 3 : 1) + "%";
}

export function EquityCalculator({
  study,
  onResult,
}: {
  study?: StudyCards;
  onResult?: (result: EquityResult) => void;
}) {
  const [players, setPlayers] = useState<PlayerForm[]>(() => {
    const loaded = study?.players ?? [];
    return Array.from({ length: Math.max(2, loaded.length) }, (_, i) =>
      loaded[i]
        ? {
            ...blank(i),
            ...loaded[i],
            kind: loaded[i].range ? ("range" as const) : ("known" as const),
            range: loaded[i].range ?? "",
          }
        : blank(i),
    );
  });
  const [board, setBoard] = useState<(Card | null)[]>(
    study?.board ?? [null, null, null, null, null],
  );
  const [dead, setDead] = useState<(Card | null)[]>([null]);
  const [mode, setMode] = useState<NonNullable<EquityOptions["mode"]>>("auto");
  const [samples, setSamples] = useState(String(limits.defaultSamples));
  const [seed, setSeed] = useState("1");
  const [progress, setProgress] = useState<EquityProgress | null>(null);
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [completed, setCompleted] = useState<Completed | null>(null);
  const active = useRef<Worker | null>(null);

  useEffect(() => () => active.current?.terminate(), []);
  const all = [
    ...board,
    ...dead,
    ...players.flatMap((player) =>
      player.kind === "known" ? player.cards : [],
    ),
  ];
  const update = (i: number, patch: Partial<PlayerForm>) =>
    setPlayers((current) =>
      current.map((player, index) =>
        index === i ? { ...player, ...patch } : player,
      ),
    );
  function run() {
    if (active.current) return;
    setCompleted(null);
    setError("");
    setNotice("");
    const started = performance.now();
    try {
      if (
        board.some(
          (card, i) => card !== null && board.slice(0, i).includes(null),
        )
      )
        throw new Error("Fill board cards from left to right.");
      const payload: WorkerRequest = {
        input: {
          players: players.map((player) =>
            player.kind === "known"
              ? { kind: "known", cards: knownCards(player.cards) }
              : { kind: "range", entries: parseRange(player.range) },
          ),
          board: knownCards(board),
          dead: knownCards(dead),
        },
        options: {
          mode,
          samples: mode === "exact" ? undefined : Number(samples),
          seed: mode === "exact" ? undefined : Number(seed),
        },
      };
      if (typeof Worker === "undefined")
        throw new Error("This browser does not support calculation workers.");
      const worker = new Worker(
        new URL("../../application/poker/equity/worker.ts", import.meta.url),
        { type: "module" },
      );
      active.current = worker;
      setRunning(true);
      setProgress(null);
      let startupMs = 0;
      function close() {
        worker.terminate();
        active.current = null;
        setRunning(false);
      }
      worker.onmessage = (event: MessageEvent<WorkerReply>) => {
        if (active.current !== worker) return;
        const reply = event.data;
        if (reply.kind === "ready") {
          startupMs = performance.now() - started;
          worker.postMessage(payload);
        } else if (reply.kind === "progress") setProgress(reply.progress);
        else if (reply.kind === "result") {
          onResult?.(reply.result);
          setCompleted({
            result: reply.result,
            runtimeMs: reply.runtimeMs,
            startupMs,
            labels: players.map((p) => p.label),
          });
          close();
        } else {
          setError(reply.message);
          close();
        }
      };
      worker.onerror = () => {
        if (active.current !== worker) return;
        setError(
          "The calculation worker could not start. Reload the page and try again.",
        );
        close();
      };
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "The calculation could not be started.",
      );
    }
  }
  function cancel() {
    active.current?.terminate();
    active.current = null;
    setRunning(false);
    setProgress(null);
    setNotice("Calculation cancelled.");
  }
  return (
    <div className="space-y-4">
      {study && (
        <Panel className="space-y-1 p-3" aria-label="Historical scenario">
          <h3 className="font-medium">Historical scenario</h3>
          <p className="text-sm text-muted-foreground">{study.notice}</p>
        </Panel>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          run();
        }}
        className="space-y-3"
      >
        <fieldset disabled={running} className="min-w-0 space-y-3">
          <Panel className="grid grid-cols-2 gap-3 p-3 sm:grid-cols-4">
            <label className="grid min-w-0 gap-1 text-sm">
              Players
              <select
                className={field}
                value={players.length}
                onChange={(e) =>
                  setPlayers(
                    Array.from(
                      { length: Number(e.target.value) },
                      (_, i) => players[i] ?? blank(i),
                    ),
                  )
                }
              >
                {Array.from({ length: limits.players - 1 }, (_, i) => (
                  <option key={i} value={i + 2}>
                    {i + 2}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid min-w-0 gap-1 text-sm">
              Method
              <select
                className={field}
                value={mode}
                onChange={(e) =>
                  setMode(e.target.value as NonNullable<EquityOptions["mode"]>)
                }
              >
                <option value="auto">Automatic</option>
                <option value="exact">Exact</option>
                <option value="simulation">Simulation</option>
              </select>
            </label>
            {mode !== "exact" && (
              <>
                <label className="grid min-w-0 gap-1 text-sm">
                  Samples
                  <input
                    className={field}
                    type="number"
                    min="1"
                    max={limits.maxSamples}
                    value={samples}
                    required
                    onChange={(e) => setSamples(e.target.value)}
                  />
                </label>
                <label className="grid min-w-0 gap-1 text-sm">
                  Seed
                  <input
                    className={field}
                    type="number"
                    min="0"
                    max={0xffffffff}
                    value={seed}
                    required
                    onChange={(e) => setSeed(e.target.value)}
                  />
                </label>
              </>
            )}
          </Panel>
          <div className="grid items-start gap-3 sm:grid-cols-2">
            {players.map((player, i) => (
              <Panel
                key={i}
                className="min-w-0 space-y-2 p-3"
                aria-label={player.label + " input"}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="break-all text-sm font-semibold">
                    {player.label}
                  </h3>
                  <label className="grid min-w-0 gap-1 text-xs">
                    Input for {player.label}
                    <select
                      className={field}
                      value={player.kind}
                      onChange={(e) =>
                        update(i, {
                          kind: e.target.value as PlayerForm["kind"],
                        })
                      }
                    >
                      <option value="known">Known cards</option>
                      <option value="range">Explicit range</option>
                    </select>
                  </label>
                </div>
                {player.kind === "known" ? (
                  <CardPicker
                    title="Hole cards"
                    labels={["Card 1", "Card 2"]}
                    cards={player.cards}
                    known={all}
                    onChange={(cards) => update(i, { cards })}
                  />
                ) : (
                  <label className="grid gap-1 text-sm">
                    Range for {player.label}
                    <textarea
                      className={field + " py-2"}
                      rows={2}
                      placeholder="AA, AKs:0.5, AsKd"
                      maxLength={8000}
                      value={player.range}
                      onChange={(e) => update(i, { range: e.target.value })}
                    />
                    <span className="text-xs text-muted-foreground">
                      Enter classes or exact combinations. Optional weights
                      apply to each combination.
                    </span>
                  </label>
                )}
              </Panel>
            ))}
          </div>
          <Panel className="grid gap-4 p-3 sm:grid-cols-2">
            <CardPicker
              title="Community board"
              labels={["Flop 1", "Flop 2", "Flop 3", "Turn", "River"]}
              cards={board}
              known={all}
              onChange={setBoard}
            />
            <div className="min-w-0 space-y-2">
              <CardPicker
                title="Known dead cards"
                labels={dead.map((_, i) => "Dead " + (i + 1))}
                cards={dead}
                known={all}
                onChange={setDead}
              />
              {dead.length < 43 && dead.at(-1) !== null && (
                <button
                  className={buttonVariants("outline", "min-h-11")}
                  type="button"
                  onClick={() => setDead([...dead, null])}
                >
                  Add dead card
                </button>
              )}
            </div>
          </Panel>
        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          <button
            className={buttonVariants("default", "min-h-11")}
            disabled={running}
            type="submit"
          >
            Calculate equity
          </button>
          {running && (
            <button
              type="button"
              className={buttonVariants("outline", "min-h-11")}
              onClick={cancel}
            >
              Cancel calculation
            </button>
          )}
        </div>
        {running && (
          <div className="space-y-1 text-sm" role="status">
            <p>
              {!progress
                ? "Starting calculation worker…"
                : progress.phase === "planning"
                  ? "Checking legal assignments…"
                  : `Evaluating ${progress.completed.toLocaleString()} of ${progress.total.toLocaleString()} outcomes…`}
            </p>
            <progress
              aria-label="Calculation progress"
              className="w-full accent-primary"
              value={progress?.completed}
              max={progress?.total ?? 1}
            />
          </div>
        )}
        {notice && (
          <p role="status" className="text-sm text-muted-foreground">
            {notice}
          </p>
        )}
        {error && (
          <p
            role="alert"
            className="rounded-md border border-destructive/40 p-3 text-sm"
          >
            {error}
          </p>
        )}
      </form>
      {completed && <Results completed={completed} />}
    </div>
  );
}

function Results({
  completed: { result, runtimeMs, startupMs, labels },
}: {
  completed: Completed;
}) {
  const exact = result.method === "exact";
  return (
    <Panel className="space-y-4 p-3 sm:p-4" aria-label="Equity results">
      <div>
        <h3 className="font-semibold">
          {exact ? "Exact equity" : "Simulated equity estimate"}
        </h3>
        <p className="text-sm text-muted-foreground">
          {result.outcomes.toLocaleString()}{" "}
          {exact ? "legal outcomes" : "sampled outcomes"}. Tied winners divide
          the pot equally.
        </p>
      </div>
      <div className="overflow-auto">
        <table className="w-full table-fixed text-left text-xs sm:text-sm">
          <thead className="text-muted-foreground">
            <tr>
              <th className="w-[27%] py-2" scope="col">
                Player
              </th>
              <th className="w-[19%]" scope="col">
                Pot share
              </th>
              <th className="w-[18%]" scope="col">
                Win
              </th>
              <th className="w-[18%]" scope="col">
                Tie
              </th>
              <th className="w-[18%]" scope="col">
                Loss
              </th>
            </tr>
          </thead>
          <tbody>
            {result.players.map((row, i) => {
              const pocket = result.input.players[i];
              const name =
                pocket.kind === "known"
                  ? pocket.cards.join(" ")
                  : pocket.entries
                      .map(
                        ({ selection, weight }) =>
                          selection + (weight ? ":" + weight : ""),
                      )
                      .join(", ");
              return (
                <tr
                  key={i}
                  className="border-t border-border align-top tabular-nums"
                >
                  <th scope="row" className="py-2 pr-1 font-medium">
                    <span className="break-all">{labels[i]}</span>
                    <span
                      className="block truncate font-normal text-muted-foreground"
                      title={name}
                    >
                      {name}
                    </span>
                  </th>
                  <td className="py-2 pr-1 font-semibold">
                    {percentage(row.equity, exact)}
                    <div
                      aria-hidden="true"
                      className="mt-1 h-1 rounded bg-muted"
                    >
                      <span
                        className="block h-full rounded bg-primary"
                        style={{ width: ratio(row.equity) * 100 + "%" }}
                      />
                    </div>
                  </td>
                  <td className="py-2">{percentage(row.win, exact)}</td>
                  <td className="py-2">{percentage(row.tie, exact)}</td>
                  <td className="py-2">{percentage(row.loss, exact)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!exact && (
        <div className="text-sm text-muted-foreground">
          <p>Estimated standard error of pot share</p>
          <ul>
            {result.players.map((row, i) => (
              <li key={i}>
                {labels[i]} ·{" "}
                {row.stdError === null
                  ? "Unavailable"
                  : (row.stdError * 100).toFixed(2) + " percentage points"}
              </li>
            ))}
          </ul>
        </div>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer py-2 font-medium">
          Calculation details
        </summary>
        <dl className="grid gap-x-4 gap-y-1 break-words sm:grid-cols-[auto_1fr]">
          <dt>Engine</dt>
          <dd>{result.version}</dd>
          <dt>Requested method</dt>
          <dd>{result.mode}</dd>
          <dt>Board</dt>
          <dd>{result.input.board.join(" ") || "Preflop"}</dd>
          <dt>Dead cards</dt>
          <dd>{result.input.dead?.join(" ") || "None"}</dd>
          <dt>Runtime</dt>
          <dd>
            {runtimeMs.toFixed(1)} ms · worker startup {startupMs.toFixed(1)} ms
          </dd>
          {result.seed !== null && (
            <>
              <dt>Simulation</dt>
              <dd>
                Seed {result.seed} · {result.completedSamples?.toLocaleString()}{" "}
                of {result.requestedSamples?.toLocaleString()} requested samples
              </dd>
            </>
          )}
          {result.estimatedOutcomes !== null && (
            <>
              <dt>Enumeration workload</dt>
              <dd>
                {result.estimatedOutcomes.toLocaleString()} legal outcomes
              </dd>
            </>
          )}
          {result.weightConvention && (
            <>
              <dt>Range weights</dt>
              <dd>{result.weightConvention}</dd>
            </>
          )}
          {result.input.players.map((p, i) =>
            p.kind === "range" ? (
              <div className="contents" key={i}>
                <dt>{labels[i]} range</dt>
                <dd>
                  {p.entries
                    .map((e) => e.selection + (e.weight ? ":" + e.weight : ""))
                    .join(", ")}
                </dd>
              </div>
            ) : null,
          )}
        </dl>
        {result.warnings.map((warning) => (
          <p className="mt-2 text-muted-foreground" key={warning}>
            {warning}
          </p>
        ))}
      </details>
    </Panel>
  );
}
