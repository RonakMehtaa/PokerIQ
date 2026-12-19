import {
  reliableSourceLabel,
  playerScope,
} from "@/application/poker/statistics/player-analysis";
import { replayUrl } from "@/application/poker/replay/queue";
import Link from "next/link";
import { playerLabel } from "@/application/poker/player-label";
import { notFound } from "next/navigation";
import {
  drillParam,
  statsFilters,
} from "@/application/poker/statistics/filters";
import { statistics } from "@/application/poker/statistics/http";
import {
  coverageLabel,
  exclusionLabel,
} from "@/application/poker/statistics/format";
import {
  definitionFor,
  isClass,
  matrixMetric,
  pageNumber,
  positionNames,
  selectedPlayer,
  studyUrl,
  validUnit,
  type Query,
} from "@/application/poker/statistics/study";
import {
  Pagination,
  SampleNote,
  tableClass,
  titleFor,
} from "@/components/study/shared";
import { Card } from "@/components/ui/card";
import { isUuid } from "@/application/poker/imports/model";

export const metadata = { title: "Supporting hands" };
const path = "/players/hands";
export default async function StudyHands({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const query = await searchParams;
  const player = selectedPlayer(query.player);
  const metric = drillParam(query.metric);
  const bucket =
    query.bucket === "numerator" || query.bucket === "exclusions"
      ? query.bucket
      : "denominator";
  const page = pageNumber(query.page);
  const advanced = statsFilters(query);
  const starting = isClass(query.starting) ? query.starting : undefined;
  const relative = advanced.relative;
  const unit = validUnit(query.unit);
  const view =
    query.view === "relative" || query.view === "multiway"
      ? query.view
      : "preflop";
  const filters = {
    ...playerScope(query).filters,
    ...(starting ? { starting } : {}),
    ...(relative ? { relative } : {}),
    ...(unit ? { unit } : {}),
    player,
  };
  const state = {
    player,
    starting,
    relative,
    unit,
    view,
    metric: metric ?? undefined,
    bucket,
    back: typeof query.back === "string" ? query.back : undefined,
    matrix: matrixMetric(query.matrix),
    selectedUnit: validUnit(query.selectedUnit),
    opponent1: isUuid(query.opponent1) ? query.opponent1 : undefined,
    opponent2: isUuid(query.opponent2) ? query.opponent2 : undefined,
  };
  const repo = await statistics();
  const [identity, drill, hands] = await Promise.all([
    repo.studyIdentities(player === "hero" ? [] : [player]),
    metric ? repo.drill(filters, metric, bucket, (page - 1) * 24) : [],
    metric ? [] : repo.studyHands(filters, player, (page - 1) * 24),
  ]);
  if (
    player !== "hero" &&
    (!identity[0] ||
      (!identity[0].hero && !reliableSourceLabel(identity[0].source_key)))
  )
    notFound();
  const back =
    query.back === "matrix"
      ? studyUrl("/reports/starting-hands", query, {
          cell: starting,
          metric: state.matrix,
          unit: state.selectedUnit,
        })
      : query.back === "positions"
        ? studyUrl("/reports/positions", query, { view, unit })
        : query.back === "compare"
          ? studyUrl("/players/compare", query, {
              opponent1: state.opponent1,
              opponent2: state.opponent2,
              player: undefined,
            })
          : studyUrl("/players/" + player, query, { player: undefined });
  const title = metric ? titleFor(metric) : undefined;
  return (
    <div className="mx-auto min-w-0 max-w-5xl space-y-4">
      <header>
        <Link href={back} className="text-sm text-primary underline">
          Back to study report
        </Link>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">
          {title ? `${title} evidence` : "Supporting hands"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {identity[0] ? playerLabel(identity[0]) : "Hero"}
          {starting ? ` · ${starting}` : ""}
          {relative ? ` · ${positionNames[relative]}` : ""}
          {metric ? ` · ${bucket}` : ""}
        </p>
        {metric && title && (
          <p className="mt-1 text-sm text-muted-foreground">
            {definitionFor(metric, title)}
          </p>
        )}
      </header>
      <Link
        href={replayUrl(query, { queue: "study", page: undefined })}
        className="inline-flex min-h-11 items-center text-sm text-primary underline"
      >
        Replay supporting hands
      </Link>
      <SampleNote query={query} />
      {metric && (
        <nav
          aria-label="Evidence buckets"
          className="flex flex-wrap gap-3 text-sm"
        >
          {["numerator", "denominator", "exclusions"].map((value) => (
            <Link
              key={value}
              aria-current={bucket === value ? "page" : undefined}
              className="text-primary underline"
              href={studyUrl(path, query, { ...state, bucket: value })}
            >
              {value}
            </Link>
          ))}
        </nav>
      )}
      <Card className="overflow-x-auto">
        <table className={tableClass}>
          <thead>
            <tr>
              <th>Hand</th>
              <th>Seat</th>
              {metric ? (
                <>
                  <th>Evidence</th>
                  <th>Supporting actions</th>
                </>
              ) : (
                <>
                  <th>Position</th>
                  <th>Class</th>
                  <th>Coverage</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {drill.map((row, i) => (
              <tr key={row.hand_id + ":" + i}>
                <td>
                  <Link
                    className="text-primary underline"
                    href={`/hand-history/${row.hand_id}?revision=${row.revision_id}`}
                  >
                    Open hand
                  </Link>
                </td>
                <td>{row.seat_index}</td>
                <td>
                  {row.outcome
                    ? (exclusionLabel[row.outcome] ?? row.outcome)
                    : `${row.numerator} / ${row.denominator}`}
                </td>
                <td>
                  {row.supporting_sequences?.map((x) => x + 1).join(", ") ||
                    "—"}
                </td>
              </tr>
            ))}
            {hands.slice(0, 24).map((row) => (
              <tr key={row.hand_id + ":" + row.seat_index}>
                <td>
                  <Link
                    className="text-primary underline"
                    href={`/hand-history/${row.hand_id}?revision=${row.revision_id}`}
                  >
                    {row.native_id ??
                      row.occurred_at?.slice(0, 10) ??
                      "Open hand"}
                  </Link>
                </td>
                <td>{row.seat_index}</td>
                <td>{positionNames[row.position] ?? row.position}</td>
                <td>{row.starting ?? "Unknown"}</td>
                <td>{coverageLabel[row.coverage] ?? row.coverage}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {drill.length + hands.length === 0 && (
          <p className="p-4 text-sm text-muted-foreground">
            No hands match this evidence selection.
          </p>
        )}
      </Card>
      <Pagination
        page={page}
        more={metric ? drill.length === 24 : hands.length > 24}
        href={(n) => studyUrl(path, query, { ...state, page: String(n) })}
      />
    </div>
  );
}
