import { statistics } from "@/application/poker/statistics/http";
import { ScopeControls } from "@/components/analytics/scope";
import { sessionSelection } from "@/application/poker/statistics/filters";
import { replayUrl } from "@/application/poker/replay/queue";
import { HandActions } from "@/components/library/hand-actions";
import Link from "next/link";
import { library } from "@/application/poker/library/http";
import { pageSize, type Filters } from "@/data/supabase/library-repository";
import { positions } from "@/domain/poker/hand";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { amountText, Cards, dateText } from "@/components/library/display";

export const metadata = { title: "Hand Library" };
const field =
  "min-h-11 w-full rounded-md border border-border bg-background px-2 text-base";
export default async function HandLibraryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const input = await searchParams;
  const f: Filters = Object.fromEntries(
    Object.entries(input).filter(
      (pair): pair is [string, string] => typeof pair[1] === "string",
    ),
  );
  const selected = sessionSelection(input.sessions);
  if (selected.length) f.sessions = selected.join(",");
  const { repo } = await library();
  const [{ rows, total, page }, options, scopeOptions] = await Promise.all([
    repo.list(f),
    repo.options(),
    statistics().then((repo) => repo.analyticalOptions()),
  ]);
  function select(
    name: string,
    label: string,
    choices: readonly (readonly [string, string])[],
  ) {
    return (
      <label className="grid min-w-0 gap-1 text-sm">
        {label}
        <select name={name} defaultValue={f[name] ?? ""} className={field}>
          <option value="">Any</option>
          {choices.map(([value, title]) => (
            <option key={value} value={value}>
              {title}
            </option>
          ))}
        </select>
      </label>
    );
  }
  function text(name: string, label: string, type = "text") {
    return (
      <label className="grid min-w-0 gap-1 text-sm">
        {label}
        <input
          name={name}
          type={type}
          defaultValue={f[name] ?? ""}
          maxLength={100}
          className={field}
        />
      </label>
    );
  }
  const href = (next: number) =>
    "/hand-history?" +
    new URLSearchParams({
      ...Object.fromEntries(
        Object.entries(f).filter((pair): pair is [string, string] =>
          Boolean(pair[1]),
        ),
      ),
      page: String(next),
    });
  const unit = (row: (typeof rows)[number]) => row.currency ?? "chips";
  const inputActive = Object.keys(f).some((k) => k !== "page");
  return (
    <div className="min-w-0 space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold sm:text-3xl">Hand History</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Review imported hands and live notes, or reconstruct a completed
            hand.
          </p>
        </div>
        <Link
          className={buttonVariants("outline", "min-h-11")}
          href={replayUrl(f, { queue: "library", page: undefined })}
        >
          Review matching hands
        </Link>
        <Link
          href="/hand-history/build"
          className={buttonVariants("default", "min-h-11")}
        >
          Build hand
        </Link>
      </header>
      <ScopeControls
        path="/hand-history"
        query={f}
        options={scopeOptions}
        units={[]}
        observed={total}
      />
      <Card className="p-3">
        <form className="space-y-3">
          {[
            "scope",
            "range",
            "sessions",
            "sessionScope",
            "undated",
            "player",
            "batch",
            "unit",
            "pot",
            "depth",
            "tableSize",
            "flopCohort",
            "flopPlayers",
            "flopPosition",
            "aggressor",
            "cardCoverage",
            "capacity",
          ].map(
            (key) =>
              f[key] && (
                <input key={key} name={key} type="hidden" value={f[key]} />
              ),
          )}
          <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] sm:items-end">
            {text("q", "Search hand ID, alias, venue or notes")}
            {select("sort", "Sort", [
              ["old", "Oldest first"],
              ["profit", "Highest net"],
              ["loss", "Lowest net"],
              ["capacity", "Largest table"],
            ])}
            <button
              className={buttonVariants("default", "min-h-11")}
              type="submit"
            >
              Apply filters
            </button>
          </div>
          <details open={inputActive || undefined}>
            <summary className="cursor-pointer py-2 text-sm font-medium">
              More filters
            </summary>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-6">
              {select("undated", "Date coverage", [["true", "Undated only"]])}
              {text("from", "From (UTC)", "date")}
              {text("to", "Through (UTC)", "date")}
              {select("mode", "Game", [
                ["cash", "Cash"],
                ["tournament", "Tournament"],
              ])}
              {select("source", "Source", [
                ["import", "Imported"],
                ["live", "Live"],
                ["manual", "Detailed manual"],
              ])}
              {text("small", "Small blind (minor units)")}
              {text("big", "Big blind (minor units)")}
              {text("currency", "Currency code")}
              {select(
                "session",
                "Session",
                options.sessions.map((s) => [
                  s.id,
                  s.label ?? "Unnamed session",
                ]),
              )}
              {select(
                "tournament",
                "Tournament",
                options.tournaments.map((t) => [
                  t.id,
                  t.label ?? t.native_id ?? "Unnamed tournament",
                ]),
              )}
              {select(
                "position",
                "Hero position",
                positions.map((p) => [p, p]),
              )}
              {text("starting", "Starting ranks, e.g. AK")}
              {select("shape", "Card shape", [
                ["suited", "Suited"],
                ["offsuit", "Offsuit"],
                ["pair", "Pocket pair"],
              ])}
              {select("result", "Known result", [
                ["profit", "Profit"],
                ["loss", "Loss"],
                ["even", "Break-even"],
              ])}
              {select("status", "Completion", [
                ["complete", "Complete"],
                ["partial", "Partial or incomplete"],
              ])}
              {text("tag", "Tag")}
              <label className="flex min-h-11 items-center gap-2 self-end text-sm">
                <input
                  name="review"
                  type="checkbox"
                  value="1"
                  defaultChecked={f.review === "1"}
                />
                Review later
              </label>
            </div>
          </details>
          {inputActive && (
            <Link
              className="text-sm text-primary underline"
              href="/hand-history"
            >
              Clear filters
            </Link>
          )}
        </form>
      </Card>
      <p className="text-sm text-muted-foreground">
        {total} {total === 1 ? "hand" : "hands"}
      </p>
      {!rows.length ? (
        <Card className="p-6 text-sm text-muted-foreground">
          {inputActive
            ? "No hands match these filters."
            : "No hands yet. Import a history, log a live hand, or build one here."}
        </Card>
      ) : (
        <>
          <div className="space-y-2 xl:hidden">
            {rows.map((row) => (
              <Card className="space-y-2 p-3" key={row.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link
                    href={"/hand-history/" + row.id}
                    className="inline-flex min-h-11 items-center font-medium text-primary"
                  >
                    {dateText(row.occurred_at)}
                  </Link>
                  <span className="text-xs text-muted-foreground">
                    {row.status} · {row.mode} ·{" "}
                    {row.namespace === "live-logger" ? "live" : row.origin}
                  </span>
                </div>
                <Cards cards={row.hero_cards} label="Hero cards" />{" "}
                <span className="text-sm">
                  {row.position ?? "Unknown position"}
                </span>
                <p className="text-xs text-muted-foreground">
                  {amountText(row.small, row.minor_scale ?? 0)}/
                  {amountText(row.big, row.minor_scale ?? 0)} {unit(row)} ·{" "}
                  {row.capacity} seats ·{" "}
                  {row.session_name ?? row.tournament ?? "Unassigned"}
                </p>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Cards cards={row.board} label="Board" />{" "}
                  <span>
                    {row.net == null
                      ? "Unknown net"
                      : `${amountText(row.net, row.minor_scale ?? 0)} ${unit(row)} · ${row.net_kind}`}
                  </span>
                </div>
                {!!row.tags?.length && (
                  <p className="break-words text-xs text-muted-foreground">
                    {row.tags.join(" · ")}
                  </p>
                )}
                {row.id && row.revision_id && (
                  <HandActions id={row.id} revision={row.revision_id} />
                )}
              </Card>
            ))}
          </div>
          <Card className="hidden overflow-hidden xl:block">
            <table className="w-full table-fixed text-left text-xs">
              <thead className="border-b border-border bg-muted/40">
                <tr>
                  {[
                    "Hand / time",
                    "Hero",
                    "Game / stakes",
                    "Session / tournament",
                    "Board",
                    "Net / status",
                    "Tags",
                  ].map((t) => (
                    <th key={t} scope="col" className="p-2">
                      {t}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((row) => (
                  <tr key={row.id} className="align-top">
                    <td className="break-words p-2">
                      <Link
                        className="font-semibold text-primary"
                        href={"/hand-history/" + row.id}
                      >
                        {dateText(row.occurred_at)}
                      </Link>
                      <p>
                        {row.native_hand_id ?? "Manual"} · {row.namespace}
                      </p>
                    </td>
                    <td className="p-2">
                      <Cards cards={row.hero_cards} label="Hero cards" />
                      <p>{row.position ?? "Unknown position"}</p>
                    </td>
                    <td className="p-2">
                      {row.mode} · {row.capacity} seats
                      <p>
                        {amountText(row.small, row.minor_scale ?? 0)}/
                        {amountText(row.big, row.minor_scale ?? 0)} {unit(row)}
                      </p>
                    </td>
                    <td className="break-words p-2">
                      {row.session_name ?? "Unassigned"}
                      <p>{row.tournament}</p>
                    </td>
                    <td className="p-2">
                      <Cards cards={row.board} label="Board" />
                      {Boolean(row.board_runouts) && (
                        <p>{row.board_runouts} runouts</p>
                      )}
                    </td>
                    <td className="p-2">
                      {row.net == null
                        ? "Unknown"
                        : `${amountText(row.net, row.minor_scale ?? 0)} ${unit(row)} · ${row.net_kind}`}
                      <p>{row.status}</p>
                    </td>
                    <td className="break-words p-2">
                      {row.tags?.join(", ") || "—"}
                      {row.id && row.revision_id && (
                        <div className="mt-2">
                          <HandActions id={row.id} revision={row.revision_id} />
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}
      <nav
        className="flex flex-wrap items-center gap-2"
        aria-label="Hand library pagination"
      >
        {page > 1 && (
          <Link
            className={buttonVariants("outline", "min-h-11")}
            href={href(page - 1)}
          >
            Previous
          </Link>
        )}
        <span className="text-sm text-muted-foreground">Page {page}</span>
        {total > page * pageSize && (
          <Link
            className={buttonVariants("outline", "min-h-11")}
            href={href(page + 1)}
          >
            Next
          </Link>
        )}
      </nav>
    </div>
  );
}
