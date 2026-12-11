"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import {
  displayMinor,
  emptyDraft,
  emptySettings,
  finances,
  playingSeconds,
  positionLabel,
  type LiveDraft,
  type LiveSession,
  type LiveSettings,
  type RecentHand,
} from "@/application/poker/live/model";
import { Field, Notes, Select, Tap, primary } from "./controls";
import { OfflineSetup } from "@/components/pwa/offline-setup";
import { Logger } from "./logger";
import { HandActions } from "@/components/library/hand-actions";

const endpoint = "/api/live-poker";
type Mode = LiveSession["mode"];
type DraftState = {
  hand: string;
  expected: string | null;
  draft: LiveDraft;
  defaults: LiveSettings;
  pending: { request: string; next: boolean; version: number } | null;
};
type Recent = { hands: RecentHand[]; count: number };
const emptyRecent: Recent = { hands: [], count: 0 };
const formatTime = (seconds: number) =>
  `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;

async function api<T>(path = "", body?: object): Promise<T> {
  const response = await fetch(
    endpoint + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const result = await response
    .json()
    .catch(() => ({ message: "The connection was interrupted. Try again." }));
  if (!response.ok)
    throw new LiveRequestError(
      response.status,
      result.message ?? "The connection was interrupted. Try again.",
    );
  return result as T;
}
function storeDraft(key: string, value: DraftState | null) {
  try {
    if (value) localStorage.setItem(key, JSON.stringify(value));
    else localStorage.removeItem(key);
  } catch {
    /* Storage can be unavailable in private browsing. */
  }
}
function restoreDraft(key: string): DraftState | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as DraftState | null;
  } catch {
    return null;
  }
}

export function LiveWorkspace({
  owner,
  initialSession = null,
}: {
  owner: string;
  initialSession?: string | null;
}) {
  const [sessions, setSessions] = useState<LiveSession[] | null>(null);
  const [view, setView] = useState<string | null>(initialSession);
  const [starting, setStarting] = useState(false);
  const [recent, setRecent] = useState<Recent>(emptyRecent);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [entry, setEntry] = useState<DraftState | null>(null);
  const [draftExists, setDraftExists] = useState(false);
  const [now, setNow] = useState(0);
  const startRequest = useRef<string | null>(null);
  const session =
    sessions?.find((s) => s.id === view) ??
    sessions?.find((s) => s.ended === null) ??
    null;
  const sessionId = session?.id;
  const draftKey = sessionId ? `pokeriq:live:v1:${owner}:${sessionId}` : "";
  useEffect(() => {
    let live = true;
    api<LiveSession[]>()
      .then((s) => {
        if (live) setSessions(s);
      })
      .catch((e: Error) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    let live = true;
    if (sessionId)
      api<Recent>("?session=" + sessionId)
        .then((r) => {
          if (live) {
            setRecent(r);
            setDraftExists(Boolean(restoreDraft(draftKey)));
          }
        })
        .catch((e: Error) => {
          if (live) setError(e.message);
        });
    return () => {
      live = false;
    };
  }, [sessionId, draftKey]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  function change(value: DraftState | null) {
    setEntry(value);
    if (draftKey) {
      const d = value?.draft;
      const meaningful =
        value &&
        (value.expected ||
          value.pending ||
          d?.position ||
          d?.hole.some(Boolean) ||
          d?.board.some(Boolean) ||
          d?.actions.length ||
          d?.stack ||
          d?.net ||
          d?.notes ||
          d?.tags.length ||
          d?.result !== "unknown");
      storeDraft(draftKey, meaningful ? value : null);
      setDraftExists(Boolean(meaningful));
    }
  }
  function begin(reopen?: RecentHand) {
    if (!session) return;
    setError("");
    setNotice("");
    const existing = restoreDraft(draftKey);
    if (existing) {
      if (reopen && existing.hand !== reopen.id) {
        setError(
          "Resume and save your current draft before editing another hand.",
        );
        return;
      }
      setEntry(
        existing.expected || existing.pending
          ? existing
          : { ...existing, defaults: session.settings },
      );
      return;
    }
    change({
      hand: reopen?.id ?? crypto.randomUUID(),
      expected: reopen?.revision ?? null,
      draft: reopen?.draft ?? emptyDraft(),
      defaults: reopen?.defaults ?? session.settings,
      pending: null,
    });
  }
  function deleted(hand: RecentHand) {
    setRecent((current) => ({
      count: Math.max(0, current.count - 1),
      hands: current.hands.filter((item) => item.id !== hand.id),
    }));
    if (restoreDraft(draftKey)?.hand === hand.id) change(null);
    setNotice("Hand permanently deleted.");
  }
  async function work(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "The operation was interrupted. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  function start(mode: Mode, values: LiveSettings) {
    startRequest.current ??= crypto.randomUUID();
    void work(async () => {
      const result = await api<LiveSession[]>("", {
        action: "start",
        mode,
        values,
        request: startRequest.current,
      });
      startRequest.current = null;
      setSessions(result);
      setView(null);
      setStarting(false);
    });
  }
  function control(action: string, values?: LiveSettings, amount?: string) {
    if (!session) return;
    void work(async () => {
      setSessions(
        await api<LiveSession[]>("", {
          action,
          values,
          amount,
          session: session.id,
          version: session.version,
          request: crypto.randomUUID(),
        }),
      );
      setNotice(action === "end" ? "Session ended." : "Session saved.");
      if (action === "end") setView(session.id);
    });
  }
  function save(next: boolean, incomplete: boolean) {
    if (!entry || !session) return;
    const attempt = entry.pending
      ? entry
      : {
          ...entry,
          draft: {
            ...entry.draft,
            coverage: incomplete
              ? ("partial_live_note" as const)
              : entry.expected
                ? entry.draft.coverage
                : ("selective_live_hand" as const),
          },
          pending: {
            request: crypto.randomUUID(),
            next,
            version: session.version,
          },
        };
    change(attempt);
    void work(async () => {
      try {
        const result = await api<Recent>("", {
          action: "save",
          session: session.id,
          version: attempt.pending!.version,
          request: attempt.pending!.request,
          hand: attempt.hand,
          expected: attempt.expected,
          values: attempt.draft,
        });
        setRecent(result);
        change(
          attempt.pending?.next
            ? {
                hand: crypto.randomUUID(),
                expected: null,
                draft: emptyDraft(),
                defaults: session.settings,
                pending: null,
              }
            : null,
        );
        setNotice(`Hand saved · ${result.count} recorded`);
      } catch (failure) {
        // Validation and concurrency failures are definite rejections. An
        // interrupted response retains the same request and exact payload.
        if (
          failure instanceof LiveRequestError &&
          failure.status >= 400 &&
          failure.status < 500
        )
          change({ ...attempt, pending: null });
        throw failure;
      }
    });
  }
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Live Poker
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Record completed hands between hands or during permitted breaks.
        </p>
      </header>
      {error && (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm text-primary">
          {notice}
        </p>
      )}
      {sessions === null && !error && (
        <p className="text-sm text-muted-foreground">Loading sessions…</p>
      )}
      {session?.mode === "cash" && session.ended === null && !entry && (
        <OfflineSetup owner={owner} session={session} />
      )}
      {session && entry ? (
        <div className="space-y-2 min-w-0">
          <a
            className="inline-flex min-h-11 items-center text-sm text-primary underline"
            href="/offline-logger"
          >
            Open offline logger
          </a>
          {entry.pending && !busy && (
            <div className="flex flex-wrap gap-2">
              <Tap className={primary} onClick={() => save(false, false)}>
                Retry save
              </Tap>
              <Tap onClick={() => setEntry(null)}>Back to session</Tap>
            </div>
          )}
          <fieldset
            disabled={busy || entry.pending !== null}
            className="min-w-0"
          >
            <Logger
              key={entry.hand}
              draft={entry.draft}
              change={(draft) => change({ ...entry, draft })}
              defaults={entry.defaults}
              mode={session.mode}
              recent={recent.hands
                .flatMap((h) => h.draft.actions.map((a) => a.amount))
                .filter(Boolean)}
              recentStacks={recent.hands
                .map((h) => ({ value: h.draft.stack, unit: h.draft.stackUnit }))
                .filter((stack) => stack.value)}
              busy={busy}
              save={save}
              cancel={() => setEntry(null)}
              editing={entry.expected !== null}
            />
          </fieldset>
        </div>
      ) : (
        <>
          {session && (
            <SessionPanel
              key={session.id + ":" + session.version}
              session={session}
              recent={recent}
              now={now || Date.parse(session.started)}
              busy={busy}
              draftExists={draftExists}
              begin={begin}
              deleted={deleted}
              control={control}
            />
          )}
          {sessions &&
            !sessions.some((item) => item.ended === null) &&
            (!starting ? (
              <Tap className={primary} onClick={() => setStarting(true)}>
                Start new session
              </Tap>
            ) : (
              <StartPanel defaults={sessions[0]} busy={busy} start={start} />
            ))}
          {!!sessions?.length && (
            <Card className="space-y-2 p-3 sm:p-4">
              <h2 className="font-semibold">Sessions</h2>
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2"
                >
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium">
                      {s.settings.venue}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {s.mode === "cash" ? "Cash" : "Tournament"} ·{" "}
                      {new Date(s.started).toLocaleDateString()}
                    </p>
                  </div>
                  <Tap
                    selected={session?.id === s.id}
                    onClick={() => {
                      if (session?.id !== s.id) {
                        setRecent(emptyRecent);
                        setDraftExists(false);
                      }
                      setView(s.id);
                      setStarting(false);
                    }}
                  >
                    {s.ended ? "Review" : "Resume session"}
                  </Tap>
                </div>
              ))}
            </Card>
          )}
        </>
      )}
    </div>
  );
}
class LiveRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function Setup({
  value,
  change,
  mode,
  levelsOnly = false,
}: {
  value: LiveSettings;
  change: (v: LiveSettings) => void;
  mode: Mode;
  levelsOnly?: boolean;
}) {
  function field(key: keyof LiveSettings, label: string, numeric = false) {
    return (
      <Field
        label={label}
        numeric={numeric}
        value={String(value[key])}
        onChange={(e) => change({ ...value, [key]: e.target.value })}
      />
    );
  }
  return (
    <div className="space-y-2">
      {!levelsOnly && (
        <div className="grid grid-cols-2 gap-2">
          {field("venue", "Venue")}
          <Select
            label="Currency"
            value={value.currency}
            onChange={(e) => change({ ...value, currency: e.target.value })}
          >
            {["CAD", "USD", "EUR", "GBP", "AUD", "JPY"].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </div>
      )}
      {mode === "cash" && (
        <div className="flex flex-wrap gap-1.5">
          {[
            ["1", "2"],
            ["1", "3"],
            ["2", "5"],
          ].map(([small, big]) => (
            <Tap
              key={big}
              selected={value.small === small && value.big === big}
              onClick={() => change({ ...value, small, big })}
            >
              {small}/{big}
            </Tap>
          ))}
          <Tap onClick={() => change({ ...value, small: "", big: "" })}>
            Custom
          </Tap>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        {field("small", "Small blind", true)}
        {field("big", "Big blind", true)}
        <Select
          label="Table size"
          value={value.capacity}
          onChange={(e) =>
            change({ ...value, capacity: Number(e.target.value) })
          }
        >
          {Array.from({ length: 9 }, (_, i) => (
            <option key={i} value={i + 2}>
              {i === 0 ? "Heads-up" : `${i + 2} seats`}
            </option>
          ))}
        </Select>
        <Select
          label="Ante structure"
          value={value.anteType}
          onChange={(e) =>
            change({
              ...value,
              anteType: e.target.value as LiveSettings["anteType"],
            })
          }
        >
          <option value="none">None</option>
          <option value="per-player">Per player</option>
          <option value="big-blind">Big blind ante</option>
        </Select>
      </div>
      {value.anteType !== "none" && field("ante", "Ante", true)}
      {!levelsOnly && (
        <>
          <div className="grid grid-cols-2 gap-2">
            {field("initial", "Initial buy-in", true)}
            {field("startingStack", "Starting stack (optional)", true)}
          </div>
          <details>
            <summary className="min-h-11 py-2 text-sm">Session notes</summary>
            <Notes
              value={value.notes}
              onChange={(notes) => change({ ...value, notes })}
            />
          </details>
        </>
      )}
    </div>
  );
}
function StartPanel({
  defaults,
  busy,
  start,
}: {
  defaults: LiveSession | undefined;
  busy: boolean;
  start: (mode: Mode, values: LiveSettings) => void;
}) {
  const [mode, setMode] = useState<Mode>(defaults?.mode ?? "cash");
  const [value, setValue] = useState<LiveSettings>(() =>
    defaults
      ? {
          ...emptySettings,
          ...defaults.settings,
          notes: "",
          additional: [],
          breakStarted: null,
          breakSeconds: 0,
          cashOut: "",
          expenses: "",
          tips: "",
          rewards: "",
          entries: [],
          fees: "",
          payout: "",
          bounties: "",
          refunds: "",
          finish: "",
        }
      : { ...emptySettings },
  );
  return (
    <Card className="space-y-3 p-3 sm:p-4">
      <h2 className="font-semibold">Start live session</h2>
      <div className="flex flex-wrap gap-2">
        {(["cash", "tournament"] as const).map((m) => (
          <Tap
            key={m}
            selected={mode === m}
            onClick={() => {
              if (m !== mode)
                setValue({
                  ...value,
                  small: m === "cash" ? "1" : "100",
                  big: m === "cash" ? "2" : "200",
                  ante: "",
                  anteType: "none",
                  startingStack: "",
                });
              setMode(m);
            }}
          >
            {m === "cash" ? "Cash game" : "Tournament"}
          </Tap>
        ))}
      </div>
      <Setup value={value} change={setValue} mode={mode} />
      <Tap
        className={primary + " w-full"}
        disabled={busy}
        onClick={() => start(mode, value)}
      >
        Start session
      </Tap>
    </Card>
  );
}
function SessionPanel({
  session,
  recent,
  now,
  busy,
  draftExists,
  begin,
  deleted,
  control,
}: {
  session: LiveSession;
  recent: Recent;
  now: number;
  busy: boolean;
  draftExists: boolean;
  begin: (hand?: RecentHand) => void;
  deleted: (hand: RecentHand) => void;
  control: (action: string, values?: LiveSettings, amount?: string) => void;
}) {
  const s = session.settings;
  const [settings, setSettings] = useState(s);
  const [result, setResult] = useState(s);
  const [additional, setAdditional] = useState("");
  const [checkpoint, setCheckpoint] = useState("");
  const money = finances(session);
  const format = (value: bigint | null) =>
    value === null
      ? "Unknown"
      : s.currency + " " + displayMinor(value, s.scale);
  function resultField(key: keyof LiveSettings, label: string, numeric = true) {
    return (
      <Field
        label={label}
        numeric={numeric}
        value={String(result[key] ?? "")}
        onChange={(e) => setResult({ ...result, [key]: e.target.value })}
      />
    );
  }
  return (
    <>
      <Card className="space-y-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="break-words text-xl font-semibold">{s.venue}</h2>
            <p className="text-sm text-muted-foreground">
              {session.mode === "cash" ? "Cash game" : "Tournament"} · {s.small}
              /{s.big}
              {s.ante ? ` · ante ${s.ante}` : ""} · {s.capacity} seats
            </p>
          </div>
          <span className="rounded-md border border-border px-2 py-1 text-xs">
            {session.ended ? "Ended" : s.breakStarted ? "On break" : "Active"}
          </span>
        </div>
        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-muted-foreground">Recorded hands</dt>
            <dd className="font-semibold">{recent.count}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Playing time</dt>
            <dd className="font-semibold">
              {formatTime(playingSeconds(session, now))}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Total buy-ins</dt>
            <dd className="break-words font-semibold">
              {format(money.invested)}
            </dd>
          </div>
          {session.ended && (
            <div>
              <dt className="text-muted-foreground">Session net</dt>
              <dd className="break-words font-semibold">{format(money.net)}</dd>
            </div>
          )}
        </dl>
        {!session.ended && (
          <Tap
            className={primary + " w-full"}
            disabled={busy}
            onClick={() => begin()}
          >
            {draftExists ? "Resume draft" : "Log Hand"}
          </Tap>
        )}
      </Card>
      <Card className="space-y-2 p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Recent hands</h2>
          <Link
            className="inline-flex min-h-11 items-center text-sm text-primary underline"
            href={"/hand-history?session=" + session.id}
          >
            View all hands
          </Link>
        </div>
        {recent.hands.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No recorded hands yet.
          </p>
        )}
        {recent.hands.map((hand) => (
          <div
            key={hand.id}
            className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2"
          >
            <div className="text-sm">
              <p className="font-medium">
                {hand.draft.position
                  ? positionLabel(hand.draft.position)
                  : "Unknown position"}{" "}
                ·{" "}
                {hand.draft.hole.filter(Boolean).join(" ") || "No cards noted"}
              </p>
              <p className="text-xs text-muted-foreground">
                {new Date(hand.created).toLocaleTimeString(undefined, {
                  hour: "numeric",
                  minute: "2-digit",
                })}{" "}
                · {hand.draft.result} · {hand.defaults.small}/
                {hand.defaults.big}
              </p>
            </div>
            <HandActions
              id={hand.id}
              revision={hand.revision}
              edit={() => begin(hand)}
              onDeleted={() => deleted(hand)}
            />
          </div>
        ))}
      </Card>
      <Card className="space-y-2 p-3 sm:p-4">
        {!session.ended && (
          <details>
            <summary className="min-h-11 cursor-pointer py-3 font-medium">
              Session controls
            </summary>
            <div className="space-y-3">
              <Tap disabled={busy} onClick={() => control("break")}>
                {s.breakStarted ? "End break" : "Start break"}
              </Tap>
              <div className="flex items-end gap-2">
                <Field
                  numeric
                  label={
                    session.mode === "cash"
                      ? "Additional buy-in"
                      : "Reentry amount"
                  }
                  value={additional}
                  onChange={(e) => setAdditional(e.target.value)}
                />
                <Tap
                  disabled={busy || !additional}
                  onClick={() => control("buy-in", undefined, additional)}
                >
                  Add
                </Tap>
              </div>
              <div className="flex items-end gap-2">
                <Field
                  numeric
                  label="Stack checkpoint"
                  value={checkpoint}
                  onChange={(e) => setCheckpoint(e.target.value)}
                />
                <Tap
                  disabled={busy || !checkpoint}
                  onClick={() => control("checkpoint", undefined, checkpoint)}
                >
                  Record stack
                </Tap>
              </div>
              <Setup
                value={settings}
                change={setSettings}
                mode={session.mode}
                levelsOnly
              />
              <Tap disabled={busy} onClick={() => control("levels", settings)}>
                Save blinds and table size
              </Tap>
            </div>
          </details>
        )}
        <details>
          <summary className="min-h-11 cursor-pointer py-3 font-medium">
            {session.ended ? "Review session results" : "End session"}
          </summary>
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">
              Breaks · {formatTime(s.breakSeconds)} · {s.additional.length}{" "}
              {session.mode === "cash" ? "additional buy-ins" : "reentries"}
            </p>
            <div className="grid grid-cols-2 gap-2">
              {resultField("venue", "Venue", false)}
              {resultField("initial", "Initial buy-in")}
              {session.mode === "cash" ? (
                <>
                  {resultField("cashOut", "Cash-out")}
                  {resultField("expenses", "Expenses")}
                  {resultField("tips", "Tips")}
                  {resultField("rewards", "Rewards or rakeback")}
                </>
              ) : (
                <>
                  {resultField("finish", "Finish")}
                  {resultField("payout", "Payout")}
                  {resultField("fees", "Fees")}
                  {resultField("bounties", "Bounties")}
                  {resultField("refunds", "Refunds")}
                </>
              )}
            </div>
            <Notes
              value={result.notes}
              onChange={(notes) => setResult({ ...result, notes })}
            />
            <Tap
              disabled={busy}
              className={primary}
              onClick={() => control(session.ended ? "review" : "end", result)}
            >
              {session.ended ? "Save results" : "End session"}
            </Tap>
          </div>
        </details>
      </Card>
    </>
  );
}
