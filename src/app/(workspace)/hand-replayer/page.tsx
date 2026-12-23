import Link from "next/link";
import { HandReview } from "@/components/hand-review/review";
import { AdjustmentRepository } from "@/data/supabase/adjustment-repository";
import { ReplayWorkspace } from "@/components/replay/workspace";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { dateText } from "@/components/library/display";
import { isUuid } from "@/application/poker/imports/model";
import { library } from "@/application/poker/library/http";
import {
  replayDetail,
  reviewQueue,
  originLink,
} from "@/application/poker/replay/http";
import {
  offset,
  queuePageSize,
  replayParams,
  replayUrl,
} from "@/application/poker/replay/queue";
import type { Query } from "@/application/poker/statistics/study";
import { positions } from "@/domain/poker/hand";

export const metadata = { title: "Hand Replayer" };
const button = buttonVariants("outline", "min-h-11");
const field =
  "min-h-11 rounded border border-border bg-background px-2 text-sm";
export default async function Replayer({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const query = await searchParams;
  const f = replayParams(query);
  const analysing = f.analysis === "1";
  const display = f.select === "1" || Boolean(f.hand);
  const index = offset(f.index);
  const windowStart = Math.max(0, index - 1);
  const selection =
    display && !f.hand ? await reviewQueue(f, windowStart, 3) : null;
  const candidate = selection?.rows.find((row) => row.idx === index);
  const shifted = Boolean(f.target && candidate?.hand_id !== f.target);
  const id = isUuid(f.hand) ? f.hand : shifted ? undefined : candidate?.hand_id;
  const revision = isUuid(f.revision) ? f.revision : undefined;
  const detail = id ? await replayDetail(id, revision) : null;
  const adjustment =
    detail && detail.input.hand.unit.kind === "currency"
      ? await (async () => {
          const { db, owner } = await library();
          return new AdjustmentRepository(db, owner).revision(detail.revision);
        })()
      : null;
  const origin = originLink(f);
  const page = offset(f.page, 40000);
  const listPath = replayUrl(f, {
    select: undefined,
    target: undefined,
    index: undefined,
    hand: undefined,
    revision: undefined,
  });
  const start = (i: number, target?: string) =>
    replayUrl(f, {
      select: "1",
      target,
      index: String(i),
      hand: undefined,
      revision: undefined,
    });
  const prev = selection?.rows.find((row) => row.idx === index - 1);
  const next = selection?.rows.find((row) => row.idx === index + 1);
  const links =
    detail?.revisions.map((row) => ({
      id: row.id,
      label:
        "Revision " +
        row.revision_no +
        (row.id === detail.current ? " · Current" : ""),
      href: replayUrl(f, { revision: row.id }),
    })) ?? [];
  const names = detail
    ? Object.fromEntries(
        detail.input.hand.seats.map((seat) => {
          const alias = detail.aliases?.find((a) => a.id === seat.playerId);
          return [
            seat.index,
            alias?.alias ?? alias?.source_key ?? "Seat " + seat.index,
          ];
        }),
      )
    : {};
  const queue = !display
    ? await reviewQueue(f, page * queuePageSize, queuePageSize)
    : null;
  const showFilters = ![
    "study",
    "stats",
    "session",
    "library",
    "analysis",
    "diagnostic",
    "historical-study",
  ].includes(f.queue);
  const options =
    queue && showFilters
      ? (await (await library()).repo.options()).sessions
      : [];
  function text(name: string, label: string, type = "text") {
    return (
      <label className="grid min-w-0 gap-1 text-xs">
        {label}
        <input
          className={field}
          name={name}
          type={type}
          maxLength={100}
          defaultValue={f[name] ?? ""}
        />
      </label>
    );
  }
  function select(
    name: string,
    label: string,
    choices: (readonly [string, string])[],
  ) {
    return (
      <label className="grid min-w-0 gap-1 text-xs">
        {label}
        <select className={field} name={name} defaultValue={f[name] ?? ""}>
          <option value="">Any</option>
          {choices.map(([value, label]) => (
            <option value={value} key={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <div className="mx-auto min-w-0 max-w-7xl space-y-3">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold">Hand Replayer</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {detail
              ? `${detail.row.native_hand_id ?? "Recorded hand"} · ${dateText(detail.input.hand.occurredAt)} · ${detail.input.hand.capacity}-max${detail.row.session_name ? " · " + detail.row.session_name : ""}`
              : "Review completed hands and save personal observations."}
          </p>
        </div>
        <nav className="flex flex-wrap gap-2" aria-label="Replay navigation">
          {origin && (
            <Link className={button} href={origin}>
              Return to report
            </Link>
          )}
          {display && (
            <Link className={button} href={listPath}>
              Review queue
            </Link>
          )}
          {!display && f.queue && (
            <Link className={button} href="/hand-replayer">
              All study hands
            </Link>
          )}
          {detail && (
            <Link
              className={buttonVariants("default", "min-h-11")}
              href={replayUrl(f, { analysis: analysing ? undefined : "1" })}
              prefetch={false}
            >
              {analysing ? "Back to replay" : "Analyse Hand"}
            </Link>
          )}
          {detail && (
            <Link
              className={button}
              href={"/hand-history/" + id + "?revision=" + detail.revision}
            >
              Hand details
            </Link>
          )}
        </nav>
      </header>
      {display && selection && (
        <Card className="flex flex-wrap items-center justify-between gap-2 p-3">
          <p className="text-sm">
            {candidate
              ? `Hand ${index + 1} of ${selection.total}`
              : `${selection.total} matching hands`}{" "}
            · {selection.reviewed} reviewed
          </p>
          <nav
            className="flex flex-wrap gap-2"
            aria-label="Replay queue navigation"
          >
            {prev && (
              <Link className={button} href={start(index - 1, prev.hand_id)}>
                Previous hand
              </Link>
            )}
            {next && (
              <>
                <Link className={button} href={start(index + 1, next.hand_id)}>
                  Next hand
                </Link>
                <Link className={button} href={start(index + 1, next.hand_id)}>
                  Skip hand
                </Link>
              </>
            )}
            {(!candidate || shifted) && selection.total > 0 && (
              <Link className={button} href={start(0)}>
                Restart queue
              </Link>
            )}
          </nav>
        </Card>
      )}
      {detail && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded border border-border bg-card px-2 py-1 text-xs">
            {detail.input.hand.status === "complete"
              ? "Complete record"
              : detail.input.hand.status === "partial"
                ? "Partial record"
                : "Incomplete record"}
          </span>
          <Link className={button} href={"/hand-history/build?hand=" + id}>
            Open detailed builder
          </Link>
          <Link
            className={button}
            prefetch={false}
            href={"/hand-lab?hand=" + id + "&revision=" + detail.revision}
          >
            Copy to Hand Lab
          </Link>
          {links.length > 1 && (
            <details className="rounded border border-border p-2 text-sm">
              <summary className="cursor-pointer">Revision history</summary>
              <ul>
                {links.map((link) => (
                  <li key={link.id}>
                    <Link
                      aria-current={
                        link.id === detail.revision ? "page" : undefined
                      }
                      className="inline-flex min-h-11 items-center text-primary underline"
                      href={link.href}
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
      {display && !detail && (
        <Card className="space-y-2 p-4">
          <h2 className="font-semibold">Hand unavailable for review</h2>
          <p className="text-sm text-muted-foreground">
            The hand may have changed, been deleted, or still belong to an
            active live session.
          </p>
        </Card>
      )}
      {detail && analysing && (
        <HandReview
          input={detail.input}
          revision={detail.revision}
          query={f}
          adjustment={adjustment}
        />
      )}
      {detail && !analysing && (
        <ReplayWorkspace
          key={id + "/" + detail.revision}
          input={detail.input}
          adjustment={adjustment}
          anchor={
            candidate?.revision_id === detail.revision
              ? (candidate?.anchor ?? null)
              : null
          }
          names={names}
          revision={detail.revision}
          current={detail.current}
          body={detail.row.note ?? ""}
          tags={detail.row.tags ?? []}
          notes={detail.notes}
          reviewed={detail.reviewed}
          next={
            next
              ? start(
                  f.reviewState === "unreviewed" ? index : index + 1,
                  next.hand_id,
                )
              : undefined
          }
          advanceSame={f.reviewState === "unreviewed"}
          revisionLinks={links}
        />
      )}
      {queue && (
        <>
          {showFilters && (
            <Card className="p-3">
              <form action="/hand-replayer" className="space-y-3">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                  {select("reviewState", "Review status", [
                    ["unreviewed", "Unreviewed"],
                    ["reviewed", "Reviewed"],
                  ])}
                  {select("review", "Review flag", [["1", "Review later"]])}
                  {select(
                    "session",
                    "Session",
                    options.map((s) => [s.id, s.label ?? "Unnamed session"]),
                  )}
                  {text("from", "From (UTC)", "date")}
                  {text("to", "Through (UTC)", "date")}
                  {text("starting", "Starting hand (e.g. AQs)")}
                  {select(
                    "position",
                    "Position",
                    positions.map((p) => [p, p]),
                  )}
                  {select(
                    "street",
                    "Recorded street",
                    ["preflop", "flop", "turn", "river", "showdown"].map(
                      (s) => [s, s],
                    ),
                  )}
                  {text("tag", "Tag")}
                  {select("mode", "Game", [
                    ["cash", "Cash"],
                    ["tournament", "Tournament"],
                  ])}
                  {select("source", "Source", [
                    ["import", "Imported"],
                    ["live", "Completed live"],
                    ["manual", "Manual"],
                  ])}
                  {select("result", "Recorded result", [
                    ["known", "Known"],
                    ["profit", "Profit"],
                    ["loss", "Loss"],
                    ["even", "Break-even"],
                  ])}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    className={buttonVariants("default", "min-h-11")}
                    type="submit"
                  >
                    Apply filters
                  </button>
                  <Link href="/hand-replayer" className={button}>
                    Reset
                  </Link>
                </div>
              </form>
            </Card>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Review queue</h2>
            <p className="text-sm text-muted-foreground">
              {queue.total} matching hands · {queue.reviewed} reviewed
            </p>
          </div>
          {queue.rows.length > 0 ? (
            <Card className="divide-y divide-border">
              {queue.rows.map((row) => (
                <div
                  key={row.idx}
                  className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
                >
                  <div>
                    <p className="font-medium">
                      {row.native_hand_id ??
                        row.session_name ??
                        "Recorded hand"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {dateText(row.occurred_at)}
                      {row.reviewed ? " · Reviewed" : ""}
                    </p>
                  </div>
                  <Link className={button} href={start(row.idx, row.hand_id)}>
                    Replay hand
                  </Link>
                </div>
              ))}
            </Card>
          ) : (
            <Card className="p-4 text-sm text-muted-foreground">
              No completed hands match these filters.
            </Card>
          )}
          <nav className="flex flex-wrap gap-2" aria-label="Queue pages">
            {page > 0 && (
              <Link
                className={button}
                href={replayUrl(f, { page: String(page - 1) })}
              >
                Previous page
              </Link>
            )}
            {(page + 1) * queuePageSize < queue.total && (
              <Link
                className={button}
                href={replayUrl(f, { page: String(page + 1) })}
              >
                Next page
              </Link>
            )}
          </nav>
        </>
      )}
    </div>
  );
}
