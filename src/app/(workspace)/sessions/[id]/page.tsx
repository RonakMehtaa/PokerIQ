import { SessionAssessment } from "@/components/analytics/session-assessment";
import {
  analyticalScope,
  analyticalUrl,
} from "@/application/poker/analytics/scope";
import { replayUrl } from "@/application/poker/replay/queue";
import Link from "next/link";
import { notFound } from "next/navigation";
import { finance } from "@/application/poker/finance/http";
import { financeUrl, sessionId } from "@/application/poker/finance/filters";
import {
  hourly,
  hours,
  money,
  stakesText,
  rate,
  unitText,
} from "@/application/poker/finance/report";
import { minor } from "@/application/poker/live/model";
import { coverageLabel } from "@/application/poker/statistics/format";
import { pageNumber, type Query } from "@/application/poker/statistics/study";
import { Pagination, tableClass } from "@/components/study/shared";
import { Summary } from "@/components/finance/shared";
import { Card } from "@/components/ui/card";

export const metadata = { title: "Session report" };
export default async function Session({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Query>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!sessionId(id)) notFound();
  const { repo, zone } = await finance(query);
  const page = pageNumber(query.page);
  const [result, study] = await Promise.all([
    repo.sessionDetail(id, zone, (page - 1) * 24),
    repo.handFinance({ zone, session: id }, "session", "day", "money"),
  ]);
  if (!result) notFound();
  const { session: s, hands, summary } = result,
    settings = s.settings;
  const stamp = (date: string | null) =>
    date
      ? new Intl.DateTimeFormat("en", {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone: zone,
        }).format(new Date(date))
      : "Unknown";
  const sessionPath = "/sessions/" + id;
  const cash = s.mode === "cash";
  const handUnit = cash ? s.unit : "chips:" + id;
  const entries = settings?.entries ?? [];
  const logged = entries.filter((e) => e.kind === "buy-in").length;
  const unlogged =
    settings?.additional.slice(
      0,
      Math.max(0, settings.additional.length - logged),
    ) ?? [];
  const basis = "Recorded session ledger";
  const imported = s.source === "online" && !settings;
  const report = study.totals;
  const recorded =
    imported && !s.started_at ? await repo.recordedSessionDates(id) : null;
  return (
    <div className="mx-auto min-w-0 max-w-7xl space-y-4">
      <Link
        className="text-sm text-primary underline"
        href={financeUrl("/sessions", query)}
      >
        Back to session history
      </Link>
      <header>
        <h1 className="text-3xl font-semibold">{s.label}</h1>
        <p className="text-sm capitalize text-muted-foreground">
          {s.mode} · {s.source} · {s.status} · {stakesText(s.stake, s.unit)} ·{" "}
          {zone}
        </p>
        <p className="mt-1 text-sm">
          {imported && "First and last recorded hands · "}
          {recorded?.first_recorded
            ? `${recorded.first_recorded.replace("T", " ")} – ${recorded.last_recorded?.replace("T", " ")} (source time, timezone unknown)`
            : `${stamp(s.started_at)} – ${stamp(s.ended_at)}`}
        </p>
      </header>
      <div className="flex flex-wrap gap-4 text-sm">
        {s.source === "live" && (
          <Link
            className="text-primary underline"
            href={"/live-poker?session=" + id}
          >
            Open in Live Poker
          </Link>
        )}
        <Link
          className="text-primary underline"
          href={analyticalUrl("/sessions/compare", query, {
            a: id,
            preset: "custom",
          })}
        >
          Compare this session
        </Link>
        <a
          className="text-primary underline"
          href={financeUrl("/api/finance", query, {
            export: "sessions",
            session: id,
          })}
        >
          Export session
        </a>
      </div>
      {query.view !== "ledger" && <SessionAssessment id={id} query={query} />}
      {query.view !== "ledger" &&
      Object.keys(analyticalScope(query).filters).some(
        (key) => !["session", "sessions", "sessionScope"].includes(key),
      ) ? (
        <Link
          className="text-sm text-primary underline"
          href={sessionPath + "?view=ledger"}
        >
          Open the full session ledger
        </Link>
      ) : (
        <>
          {imported ? (
            <Summary
              entries={[
                {
                  label: "Recorded hands",
                  value: String(s.recorded),
                  basis: "Imported hand group",
                },
                {
                  label: "Known hand net",
                  value: money(report.net, study.unit),
                  basis: `${report.reconciled ?? 0} reconciled hands`,
                },
                {
                  label: "Playing time",
                  value: "Unavailable",
                  basis: "Only hand timestamps were recorded",
                },
              ]}
            />
          ) : (
            <Summary
              entries={[
                {
                  label: "Net session result",
                  value: money(s.net, s.unit),
                  basis,
                },
                {
                  label: "Poker result before adjustments",
                  value: money(s.before, s.unit),
                  basis: `Cash-out or payout less buy-ins · ${unitText(s.unit)}`,
                },
                {
                  label: "Hourly result",
                  value: hourly(s.net, s.sec, s.unit),
                  basis,
                },
                {
                  label: "Playing time",
                  value: hours(s.sec),
                  basis: `Recorded breaks ${hours(settings?.breakSeconds ?? null)}`,
                },
                {
                  label: "Recorded hands",
                  value: String(s.recorded),
                  basis: `${s.eligible} qualified representative hands`,
                },
                {
                  label: "Reported partial hand result",
                  value: money(report.reported_net, study.unit),
                  basis: "User-reported hand outcomes",
                },
              ]}
            />
          )}
          {!imported && (
            <div className="grid min-w-0 gap-3 lg:grid-cols-2">
              <Card className="space-y-2 p-3">
                <h2 className="font-semibold">Financial timeline</h2>
                {settings ? (
                  <div className="space-y-2 text-sm">
                    <p>
                      {stamp(s.started_at)} · Initial buy-in{" "}
                      {money(minor(settings.initial, settings.scale), s.unit)}
                    </p>
                    {unlogged.map((value, i) => (
                      <p key={i}>
                        Time unavailable · Additional buy-in{" "}
                        {money(minor(value, settings.scale), s.unit)}
                      </p>
                    ))}
                    {entries.map((entry, i) => (
                      <p key={i}>
                        {stamp(entry.at)} ·{" "}
                        {entry.kind === "levels"
                          ? `Blinds changed to ${entry.small}/${entry.big}`
                          : entry.kind === "stack"
                            ? `Stack checkpoint ${entry.amount} ${cash ? unitText(s.unit) : "chips"}`
                            : `Additional buy-in ${money(minor(entry.amount, settings.scale), s.unit)}`}
                      </p>
                    ))}
                    {s.ended_at && (
                      <p>
                        {stamp(s.ended_at)} · {cash ? "Cash-out" : "Payout"}{" "}
                        {money(s.returned, s.unit)}
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      Stack checkpoints describe chips on the table. Cash-flow
                      totals use recorded buy-ins and payouts.
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    A session financial timeline is unavailable.
                  </p>
                )}
              </Card>
              <Card className="space-y-2 p-3">
                <h2 className="font-semibold">Session adjustments</h2>
                <dl className="grid grid-cols-[1fr_auto] gap-2 text-sm">
                  <dt>Total buy-ins</dt>
                  <dd>{money(s.invested, s.unit)}</dd>
                  {(cash
                    ? [
                        ["Expenses", s.expenses],
                        ["Tips", s.tips],
                        ["Rewards", s.rewards],
                      ]
                    : [
                        ["Fees", s.fees],
                        ["Bounties", s.bounties],
                        ["Refunds", s.refunds],
                      ]
                  ).map(([label, value]) => (
                    <div key={label} className="contents">
                      <dt>{label}</dt>
                      <dd>{money(value, s.unit)}</dd>
                    </div>
                  ))}
                </dl>
                {settings?.notes && (
                  <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
                    {settings.notes}
                  </p>
                )}
              </Card>
            </div>
          )}
          <section className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Hand review</h2>
              {s.ended_at && (
                <Link
                  href={replayUrl({}, { queue: "session", session: id })}
                  className="inline-flex min-h-11 items-center text-sm text-primary underline"
                >
                  Review recorded hands
                </Link>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              {summary.wins} winning · {summary.losses} losing recorded hands ·
              Largest pot {money(summary.largestPot, handUnit)} · Largest win{" "}
              {money(summary.largestWin, handUnit)} · Largest loss{" "}
              {money(summary.largestLoss, handUnit)}
            </p>
            <Card className="overflow-x-auto">
              {hands.length === 0 ? (
                <p className="p-3 text-sm text-muted-foreground">
                  No hands were recorded for this session.
                </p>
              ) : (
                <table className={tableClass}>
                  <thead>
                    <tr>
                      <th>Hand</th>
                      <th>Recorded result</th>
                      <th>Pot</th>
                      <th>Notes and review flags</th>
                      <th>Sampling</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hands.slice(0, 24).map((hand) => (
                      <tr key={hand.id}>
                        <td className="min-w-28">
                          <Link
                            className="text-primary underline"
                            href={`/hand-history/${hand.id}?revision=${hand.revision_id}`}
                          >
                            {hand.native_hand_id ?? stamp(hand.occurred_at)}
                          </Link>
                        </td>
                        <td className="whitespace-nowrap">
                          {money(hand.net, handUnit)}
                          {hand.net_kind && (
                            <p className="text-xs text-muted-foreground">
                              {hand.net_kind === "reported"
                                ? "User-reported"
                                : "Reconciled"}
                            </p>
                          )}
                        </td>
                        <td>{money(hand.largest, handUnit)}</td>
                        <td className="min-w-24 break-words text-xs">
                          {hand.note}
                          <p>{hand.tags.join(" · ")}</p>
                        </td>
                        <td className="text-xs text-muted-foreground">
                          {coverageLabel[hand.coverage] ?? hand.coverage}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
            <Pagination
              page={page}
              more={hands.length > 24}
              href={(n) => financeUrl(sessionPath, query, { page: String(n) })}
            />
          </section>
          <Card className="space-y-2 p-3">
            <h2 className="font-semibold">Representative playing statistics</h2>
            <p className="text-sm">
              VPIP {rate(report.vpip_n, report.vpip_d)} · PFR{" "}
              {rate(report.pfr_n, report.pfr_d)} · 3-bet{" "}
              {rate(report.raise_n, report.raise_d)}
            </p>
            <p className="text-xs text-muted-foreground">
              Eligible imported evidence only. Selectively logged hands remain
              available for individual review. {study.progress.pending} pending
              core derivations.
            </p>
          </Card>
        </>
      )}
    </div>
  );
}
