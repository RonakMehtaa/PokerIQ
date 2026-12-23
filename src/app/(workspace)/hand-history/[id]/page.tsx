import { replayUrl } from "@/application/poker/replay/queue";
import {
  hasPokerCraftPlayerId,
  playerLabel,
} from "@/application/poker/player-label";
import Link from "next/link";
import { notFound } from "next/navigation";
import { library } from "@/application/poker/library/http";
import { isUuid } from "@/application/poker/imports/model";
import { serializeHistoryValue } from "@/application/poker/parsing";
import { validateReplay } from "@/domain/poker/replay-validation";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { HandControls } from "@/components/library/hand-controls";
import { amountText, Cards, dateText } from "@/components/library/display";

export const metadata = { title: "Hand detail" };
export default async function HandDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ revision?: string; conflict?: string; raw?: string }>;
}) {
  const { id } = await params;
  const search = await searchParams;
  if (!isUuid(id) || (search.revision && !isUuid(search.revision))) notFound();
  const { repo } = await library();
  const data = await repo.detail(id, search.revision);
  if (!data) notFound();
  const { row, hand, revisions, aliases, conflicts, resolutions } = data;
  const revision = search.revision ?? row.revision_id;
  if (!revision) notFound();
  const scale = hand.unit.kind === "currency" ? hand.unit.scale : 0;
  const money = (v: bigint | null) => amountText(v, scale);
  const old = revision !== row.revision_id;
  const current = old ? (await repo.detail(id))?.hand : null;
  const changes = current
    ? (
        [
          ["Capacity", hand.capacity, current.capacity],
          ["Button", hand.buttonSeat, current.buttonSeat],
          ["Hero seat", hand.heroSeat, current.heroSeat],
          [
            "Blinds / ante",
            [hand.smallBlind, hand.bigBlind, hand.ante],
            [current.smallBlind, current.bigBlind, current.ante],
          ],
          ["Seats", hand.seats, current.seats],
          ["Cards", hand.cards, current.cards],
          ["Actions", hand.events, current.events],
          ["Pots", hand.pots, current.pots],
          ["Units", hand.unit, current.unit],
          ["Status", hand.status, current.status],
        ] as const
      )
        .filter(
          ([, a, b]) => serializeHistoryValue(a) !== serializeHistoryValue(b),
        )
        .map(([label]) => label)
    : [];
  const firstImportedSource = revisions.findLast(
    (r) => r.source_record_id,
  )?.source_record_id;
  const original = old
    ? (hand.provenance.source?.sourceRecordId ?? firstImportedSource)
    : firstImportedSource;
  const candidate = conflicts.find((s) => s.id === search.conflict);
  const pending =
    candidate?.status === "conflict" &&
    !resolutions.some((r) => r.source_record_id === candidate.id);
  const rawId = candidate?.id ?? (search.raw === "1" ? original : null);
  const raw = rawId ? await repo.source(rawId, id).catch(() => null) : null;
  const baseline =
    candidate && original && original !== candidate.id
      ? await repo.source(original, id).catch(() => null)
      : null;
  const choices = (await repo.options()).sessions.filter(
    (s) =>
      s.mode === row.mode &&
      (row.mode === "cash"
        ? s.currency === row.currency && s.minor_scale === row.minor_scale
        : s.tournament_id === row.tournament_id),
  );
  const ledger = validateReplay(hand);
  const net = hand.heroSeat !== null ? ledger.net?.get(hand.heroSeat) : null;
  const actor = (seat: number) => {
    const p = hand.seats.find((s) => s.index === seat)?.playerId;
    const identity = aliases.find((x) => x.id === p);
    return identity ? playerLabel(identity) : `Seat ${seat}`;
  };
  const live =
    data.live && typeof data.live === "object" && !Array.isArray(data.live)
      ? data.live.draft
      : null;
  const liveActions =
    live &&
    typeof live === "object" &&
    !Array.isArray(live) &&
    Array.isArray(live.actions)
      ? live.actions
      : [];
  return (
    <div className="mx-auto max-w-5xl min-w-0 space-y-4">
      <div className="flex flex-wrap gap-2">
        <Link
          href="/hand-history"
          className={buttonVariants("outline", "min-h-11")}
        >
          Hand Library
        </Link>
        <Link
          className="inline-flex min-h-11 items-center text-sm text-primary underline"
          href={replayUrl({}, { hand: id, revision })}
        >
          Replay hand
        </Link>
        <Link
          className={buttonVariants("outline", "min-h-11")}
          href={replayUrl({}, { hand: id, revision, analysis: "1" })}
          prefetch={false}
        >
          Analyse Hand
        </Link>
        {row.session_id && (
          <Link
            href={"/live-poker?session=" + row.session_id}
            className={buttonVariants("outline", "min-h-11")}
          >
            {row.session_name ?? "Open session"}
          </Link>
        )}
        {!old && (
          <Link
            href={"/hand-history/build?hand=" + id}
            className={buttonVariants("default", "min-h-11")}
          >
            {row.namespace === "live-logger"
              ? "Expand hand"
              : "Edit reconstruction"}
          </Link>
        )}
      </div>
      <header>
        <h1 className="break-words text-2xl font-semibold">
          Hand {hand.nativeId ?? dateText(hand.occurredAt)}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {dateText(hand.occurredAt)} · {row.mode} · {hand.status} ·{" "}
          {hand.provenance.origin === "import"
            ? "Imported observation"
            : "Manual assertion"}
        </p>
      </header>
      {old && (
        <Card className="p-3 text-sm">
          Historical revision. Fields changed from the current revision:{" "}
          {changes.join(", ") || "No canonical differences"}.
        </Card>
      )}
      <Card className="space-y-3 p-4">
        <h2 className="font-semibold">Table and players</h2>
        {aliases.some(hasPokerCraftPlayerId) && (
          <p className="text-sm text-muted-foreground">
            Seats labeled Player ID use the identifier recorded in PokerCraft.
          </p>
        )}
        <p className="text-sm">
          {hand.capacity} seats · {money(hand.smallBlind)}/
          {money(hand.bigBlind)} {row.currency ?? "chips"} · Ante{" "}
          {money(hand.ante)} · Button {hand.buttonSeat ?? "unknown"}
        </p>
        <p className="text-sm">
          Hero: {hand.heroSeat === null ? "Unknown" : actor(hand.heroSeat)}
          {hand.heroSeat !== null &&
            ` · ${hand.seats.find((s) => s.index === hand.heroSeat)?.position ?? "Unknown position"}`}
        </p>
        <ul className="divide-y divide-border">
          {[...hand.seats]
            .sort((a, b) => a.index - b.index)
            .map((s) => (
              <li
                className="flex flex-wrap items-center gap-2 py-2 text-sm"
                key={s.index}
              >
                <span className="min-w-0 break-words font-medium">
                  {s.index} · {actor(s.index)} ·{" "}
                  {s.position ?? "Unknown position"}
                </span>
                <span className="text-muted-foreground">
                  {money(s.startingStack)} → {money(s.endingStack)}
                </span>
                <Cards
                  cards={[1, 2].map(
                    (slot) =>
                      hand.cards.find(
                        (c) =>
                          c.location === "hole" &&
                          c.seat === s.index &&
                          c.slot === slot,
                      )?.card ?? null,
                  )}
                  label={
                    s.index === hand.heroSeat
                      ? "Hero cards"
                      : "Known hole cards"
                  }
                />
              </li>
            ))}
        </ul>
      </Card>
      <Card className="space-y-3 p-4">
        <h2 className="font-semibold">Board and betting actions</h2>
        {Array.from(
          { length: Math.min(hand.runouts ?? 1, 10) },
          (_, i) => i,
        ).map((i) => {
          const run = hand.runouts && hand.runouts > 1 ? i + 1 : 0;
          const cards = [1, 2, 3, 4, 5].map(
            (slot) =>
              hand.cards.find(
                (c) =>
                  c.location === "board" && c.runout === run && c.slot === slot,
              )?.card ??
              hand.cards.find(
                (c) =>
                  c.location === "board" && c.runout === 0 && c.slot === slot,
              )?.card ??
              null,
          );
          return (
            <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
              {run === 0 ? "Board" : `Runout ${run}`}{" "}
              <Cards cards={cards} label="Community cards" />
            </div>
          );
        })}
        {(
          [
            "preflop",
            "flop",
            "turn",
            "river",
            "showdown",
            "settlement",
          ] as const
        ).map((street) => {
          const actions = hand.events.filter(
            (e) => e.street === street && e.kind !== "deal",
          );
          return (
            actions.length > 0 && (
              <section key={street}>
                <h3 className="text-sm font-semibold capitalize">{street}</h3>
                <ol className="space-y-1">
                  {actions.map((e) => (
                    <li key={e.sequence} className="break-words text-sm">
                      {"seat" in e ? actor(e.seat) : ""} ·{" "}
                      {e.kind === "post"
                        ? e.forcedBet.replaceAll("_", " ")
                        : e.kind.replaceAll("_", " ")}
                      {"contributed" in e &&
                        ` · contributed ${money(e.contributed)}`}
                      {"raiseTo" in e &&
                        e.raiseTo !== null &&
                        ` · to ${money(e.raiseTo)}`}
                      {e.kind === "return" && ` · ${money(e.amount)}`}
                    </li>
                  ))}
                </ol>
              </section>
            )
          );
        })}
        {liveActions.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm">
              Original quick-log actions
            </summary>
            <pre className="mt-2 whitespace-pre-wrap break-words text-xs">
              {JSON.stringify(liveActions, null, 2)}
            </pre>
          </details>
        )}
      </Card>
      <Card className="space-y-2 p-4">
        <h2 className="font-semibold">Pots and result</h2>
        <p className="text-sm">
          Hero net:{" "}
          {net != null
            ? `${money(net)} · ledger derived`
            : !old && row.net != null
              ? `${amountText(row.net, scale)} · ${row.net_kind}`
              : "Unknown"}
        </p>
        {hand.pots.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No allocation recorded.
          </p>
        )}
        {hand.pots.map((p) => (
          <div key={p.index} className="border-t border-border pt-2 text-sm">
            <p>
              {p.index === 0 ? "Main pot" : `Side pot ${p.index}`} · Gross{" "}
              {money(p.gross)} · Rake {money(p.rake)} · Fees {money(p.fees)} ·{" "}
              {p.evidence?.kind ?? "observed"}
            </p>
            <p>
              Eligible: {p.eligibleSeats?.map(actor).join(", ") ?? "Unknown"}
            </p>
            {p.awards.map((a) => (
              <p key={a.seat + ":" + a.runout}>
                {actor(a.seat)} awarded {money(a.amount)}
                {a.runout > 0 ? ` · board ${a.runout}` : ""}
              </p>
            ))}
          </div>
        ))}
      </Card>
      <Card className="space-y-2 p-4">
        <h2 className="font-semibold">Validation</h2>
        {!hand.issues.length && (
          <p className="text-sm text-muted-foreground">
            No stored validation issues.
            {hand.status !== "complete" ? " The record is partial." : ""}
          </p>
        )}
        {hand.issues.map((issue, i) => (
          <p key={i} className="break-words text-sm">
            <code>{issue.code}</code> · {issue.message}
          </p>
        ))}
      </Card>
      <Card className="space-y-2 p-4">
        <h2 className="font-semibold">Revision history and provenance</h2>
        {revisions.map((r) => (
          <p key={r.id} className="text-sm">
            <Link
              className="font-medium text-primary underline"
              href={"/hand-history/" + id + "?revision=" + r.id}
            >
              Revision {r.revision_no}
            </Link>{" "}
            · {r.origin} · {r.status} · {dateText(r.created_at)}
            {r.id === row.revision_id ? " · current" : ""}
          </p>
        ))}
        {original && (
          <Link
            className={buttonVariants("outline", "min-h-11")}
            href={"/hand-history/" + id + "?revision=" + revision + "&raw=1"}
          >
            View original source record
          </Link>
        )}
        {conflicts
          .filter(
            (r) =>
              r.status === "conflict" ||
              resolutions.some((item) => item.source_record_id === r.id),
          )
          .map((r) => (
            <p key={r.id} className="text-sm">
              <Link
                className="text-primary underline"
                href={"/hand-history/" + id + "?conflict=" + r.id}
              >
                Inspect conflicting source
              </Link>{" "}
              ·{" "}
              {resolutions.find((item) => item.source_record_id === r.id)
                ?.decision ?? "unresolved"}
            </p>
          ))}
        {rawId && !raw && (
          <p className="text-sm text-muted-foreground">
            Source bytes are unavailable.
          </p>
        )}
        {raw && (
          <div className="grid min-w-0 gap-2 md:grid-cols-2">
            {baseline && (
              <div className="min-w-0">
                <h3 className="text-sm font-medium">Current source</h3>
                <pre className="max-h-96 overflow-y-auto whitespace-pre-wrap break-words rounded bg-muted/40 p-2 text-xs">
                  {baseline.text}
                </pre>
              </div>
            )}
            <div className="min-w-0">
              <h3 className="break-words text-sm font-medium">
                {candidate ? "Alternative" : "Original"} · {raw.name} · bytes{" "}
                {raw.record.byte_from}–{raw.record.byte_to}
              </h3>
              <pre className="max-h-96 overflow-y-auto whitespace-pre-wrap break-words rounded bg-muted/40 p-2 text-xs">
                {raw.text}
              </pre>
            </div>
          </div>
        )}
      </Card>
      <HandControls
        key={revision + ":" + search.conflict}
        id={id}
        revision={revision}
        note={row.note ?? ""}
        tags={row.tags ?? []}
        session={row.session_id}
        choices={choices.map((s) => ({
          id: s.id,
          label: s.label ?? "Unnamed session",
        }))}
        conflict={pending ? candidate.id : undefined}
        disabled={old}
      />
    </div>
  );
}
