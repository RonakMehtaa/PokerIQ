import Link from "next/link";
import {
  Topic,
  studyReplay,
  topicConfig,
  topicUrl,
  topics,
} from "@/application/poker/diagnostics/opportunities";
import type { Study, StudyReview } from "@/application/poker/diagnostics/model";
import type { Query } from "@/application/poker/statistics/study";
import { fraction } from "@/domain/poker/statistics/model";
import { decimal } from "@/application/poker/statistics/format";
import { money } from "@/application/poker/finance/report";
import { derivePositions } from "@/domain/poker/context";
import { positions, type Hand } from "@/domain/poker/hand";
import { decisionState } from "@/domain/poker/math/decision";
import { ReviewFlag } from "@/components/analysis/review";
import { OpportunityAction } from "./opportunity-actions";
import {
  reportLink,
  reportTable,
  tabStyle,
} from "@/components/statistics/report";
import type { HistoricalQueue } from "@/data/supabase/historical-study";

const pageSize = 12;
const buckets = [
  ["denominator", "All eligible"],
  ["numerator", "Action taken"],
  ["misses", "Other decisions"],
] as const;
const reviewFilters = [
  [undefined, "All hands"],
  ["remaining", "Remaining"],
  ["reviewed", "Reviewed"],
] as const;

function observed(hand: Hand | undefined, anchor: number | null) {
  if (!hand) return {};
  const hero = hand.heroSeat;
  const positions = derivePositions(hand);
  const event = hand.events.find((e) => e.sequence === anchor);
  const finalPot =
    !event && hand.pots.length > 0 && hand.pots.every((p) => p.gross !== null)
      ? hand.pots.reduce((total, p) => total + (p.gross ?? 0n), 0n)
      : null;
  const decision = anchor === null ? null : decisionState({ hand }, anchor);
  const raised =
    event &&
    hand.events.find(
      (e) =>
        e.sequence < event.sequence &&
        e.street === "preflop" &&
        e.kind === "raise",
    );
  const size = (value: bigint | null | undefined) =>
    value != null && hand.bigBlind && hand.bigBlind > 0n
      ? decimal({ numerator: value, denominator: hand.bigBlind }, 1) + " BB"
      : undefined;
  const depth = decision?.effective.flatMap((seat) =>
    seat.stack == null ? [] : [seat.stack],
  );
  return {
    cards: hand.cards
      .filter((c) => c.location === "hole" && c.seat === hero && c.card)
      .map((c) => c.card)
      .join(" "),
    board: hand.cards
      .filter((c) => c.location === "board" && c.runout === 0 && c.card)
      .map((c) => c.card)
      .join(" "),
    position: hero !== null ? (positions?.get(hero) ?? undefined) : undefined,
    opener:
      raised && "seat" in raised
        ? (positions?.get(raised.seat) ?? undefined)
        : undefined,
    action: event?.kind,
    pot: size(decision?.totalPot ?? finalPot),
    stack: depth?.length === 1 ? size(depth[0]) : undefined,
    odds:
      event?.street === "river" &&
      event.kind === "call" &&
      decision?.potOdds &&
      decision.evidence === "verified" &&
      !decision.joinedLayers
        ? decimal(decision.potOdds.required, 1, 100n) + "%"
        : undefined,
    handStatus: hand.issues.length ? "Recorded evidence" : "Completed hand",
  };
}

export function OpportunityHands({
  query,
  finding,
  queue,
  graphs,
  study,
  review,
  page,
}: {
  query: Query;
  finding: Topic;
  queue: HistoricalQueue;
  graphs: Map<string, Hand>;
  study: Study;
  review?: StudyReview;
  page: number;
}) {
  const href = (extra: Record<string, string | undefined>) =>
    topicUrl(query, finding, {
      hands: "1",
      bucket: typeof query.bucket === "string" ? query.bucket : undefined,
      studyReview:
        typeof query.studyReview === "string" ? query.studyReview : undefined,
      studyOpener:
        typeof query.studyOpener === "string" ? query.studyOpener : undefined,
      studySort:
        typeof query.studySort === "string" ? query.studySort : undefined,
      ...extra,
    }) + "#supporting-hands";
  const saved = new Set(
    study.attachments
      .filter((a) => a.collection_id === review?.collection_id)
      .map((a) => a.hand_id),
  );
  return (
    <section
      id="supporting-hands"
      className="scroll-mt-20 space-y-2 rounded-lg border border-border bg-card p-3.5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">Supporting hands</h2>
        <p className="text-sm text-muted-foreground">
          {queue.total.toLocaleString()} matching hands ·{" "}
          {queue.reviewed.toLocaleString()} reviewed ·{" "}
          {(queue.total - queue.reviewed).toLocaleString()} remaining
        </p>
      </div>
      {queue.financial.length > 0 && (
        <ul
          aria-label="Supporting financial coverage"
          className="flex flex-wrap gap-3 text-xs text-muted-foreground"
        >
          {queue.financial.map((row) => (
            <li key={row.unit}>
              {money(row.net, row.unit)} · {row.hands.toLocaleString()}{" "}
              reconciled
              {row.net_bb !== null &&
                (() => {
                  const [whole, part] = row.net_bb.split(".");
                  const denominator = 10n ** BigInt(part?.length ?? 0);
                  const numerator = BigInt(whole + (part ?? ""));
                  return ` · ${decimal(fraction(numerator, denominator), 1)} net BB (${row.bb_hands.toLocaleString()} covered)`;
                })()}
            </li>
          ))}
        </ul>
      )}
      <nav aria-label="Evidence decisions" className="flex flex-wrap gap-1">
        {finding !== "large" &&
          buckets.map(([key, label]) => (
            <Link
              key={key}
              href={href({ bucket: key })}
              className={tabStyle(
                (query.bucket ??
                  (finding === "river" ? "numerator" : "denominator")) === key,
              )}
            >
              {label}
            </Link>
          ))}
      </nav>
      <div className="flex flex-wrap justify-between gap-2">
        <nav aria-label="Review status" className="flex flex-wrap gap-1">
          {reviewFilters.map(([key, label]) => (
            <Link
              key={label}
              href={href({ studyReview: key })}
              className={tabStyle((query.studyReview ?? undefined) === key)}
            >
              {label}
            </Link>
          ))}
        </nav>
        <nav
          aria-label="Supporting hand order"
          className="flex flex-wrap gap-1"
        >
          {(finding === "large"
            ? [
                [undefined, "Largest swings"],
                ["wins", "Largest wins"],
                ["losses", "Largest losses"],
                ["recent", "Newest"],
              ]
            : finding === "river"
              ? [
                  [undefined, "Largest calls"],
                  ["recent", "Newest"],
                ]
              : []
          ).map(([key, label]) => (
            <Link
              key={label}
              href={href({ studySort: key })}
              className={tabStyle((query.studySort ?? undefined) === key)}
            >
              {label}
            </Link>
          ))}
        </nav>
      </div>
      {["cold", "reraise", "four", "facing"].includes(finding) && (
        <details
          className="text-xs text-muted-foreground"
          open={typeof query.studyOpener === "string" || undefined}
        >
          <summary className="cursor-pointer font-medium">
            First recorded raiser
            {query.studyOpener ? ` · ${query.studyOpener}` : ""}
          </summary>
          <nav
            aria-label="First recorded raiser"
            className="flex flex-wrap gap-1 pt-1"
          >
            <Link
              className={tabStyle(!query.studyOpener)}
              href={href({ studyOpener: undefined })}
            >
              Any seat
            </Link>
            {positions.map((position) => (
              <Link
                className={tabStyle(query.studyOpener === position)}
                key={position}
                href={href({ studyOpener: position })}
              >
                {position}
              </Link>
            ))}
          </nav>
        </details>
      )}
      {queue.rows.length ? (
        <div className="overflow-x-auto">
          <table className={reportTable}>
            <thead>
              <tr>
                <th>Hand / hero</th>
                <th>Hero / first raiser</th>
                <th>Board</th>
                <th>Decision / pot</th>
                <th>Net result</th>
                <th>Study</th>
              </tr>
            </thead>
            <tbody>
              {queue.rows.map((row) => {
                const details = observed(
                  graphs.get(row.revision_id),
                  row.anchor,
                );
                return (
                  <tr key={row.hand_id}>
                    <td className="min-w-24">
                      <span className="font-semibold">
                        {details.cards || "Unknown cards"}
                      </span>
                      <p className="text-xs text-muted-foreground">
                        {row.native_hand_id?.slice(-15) ??
                          row.hand_id.slice(0, 8)}
                      </p>
                    </td>
                    <td>
                      {details.position ?? "—"}{" "}
                      <span className="text-xs text-muted-foreground">
                        {details.opener ? " / " + details.opener : ""}
                      </span>
                    </td>
                    <td className="min-w-24">{details.board || "—"}</td>
                    <td className="min-w-36">
                      <p className="capitalize">
                        {details.action ?? "—"}
                        {details.pot ? " · " + details.pot + " pot" : ""}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {details.stack
                          ? details.stack + " effective at decision"
                          : (details.handStatus ?? "Evidence available")}
                      </p>
                      {details.odds && (
                        <p className="text-xs text-muted-foreground">
                          Break-even pot share {details.odds}
                        </p>
                      )}
                    </td>
                    <td className="whitespace-nowrap">
                      {row.net === null ? "—" : money(row.net, row.unit)}
                    </td>
                    <td>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link
                          className={reportLink + " mr-1"}
                          prefetch={false}
                          href={studyReplay(query, finding, {
                            select: "1",
                            target: row.hand_id,
                            index: String(row.idx),
                          })}
                        >
                          Replay
                        </Link>
                        <Link
                          className={reportLink}
                          prefetch={false}
                          href={studyReplay(query, finding, {
                            select: "1",
                            target: row.hand_id,
                            index: String(row.idx),
                            analysis: "1",
                          })}
                        >
                          Analyse Hand
                        </Link>
                        <ReviewFlag
                          hand={row.hand_id}
                          revision={row.revision_id}
                          reviewed={row.reviewed}
                        />
                        <OpportunityAction
                          config={topicConfig(query, finding)}
                          review={review}
                          hand={row.hand_id}
                          attached={saved.has(row.hand_id)}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="px-2 py-3 text-sm text-muted-foreground">
          No completed hands match these filters.
        </p>
      )}
      <div className="flex flex-wrap gap-4 text-sm">
        {page > 1 && (
          <Link
            className={reportLink}
            href={href({ studyPage: String(page - 1) })}
          >
            Previous page
          </Link>
        )}
        {page * pageSize < queue.total && (
          <Link
            className={reportLink}
            href={href({ studyPage: String(page + 1) })}
          >
            Next page
          </Link>
        )}
      </div>
      {topics[finding].metric === "net" && (
        <p className="text-xs text-muted-foreground">
          Win and loss sorting uses reconciled net big blinds for cash and chip
          totals for a selected tournament. Check the replay for contributions,
          results and any covered all-in adjustment.
        </p>
      )}
    </section>
  );
}
