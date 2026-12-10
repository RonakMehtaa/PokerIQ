import { replayUrl } from "@/application/poker/replay/queue";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isUuid } from "@/application/poker/imports/model";
import { statistics } from "@/application/poker/statistics/http";
import { coverageLabel } from "@/application/poker/statistics/format";
import {
  emptyGroup,
  profileGroups,
  profileKeys,
  studyFilters,
  studyGroups,
  studyUrl,
  type Query,
} from "@/application/poker/statistics/study";
import {
  MetricDetails,
  SampleNote,
  StudyFilters,
  StudyNav,
  StudyStatus,
} from "@/components/study/shared";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";

export const metadata = { title: "Player profile" };
export default async function Profile({
  params,
  searchParams,
}: {
  params: Promise<{ player: string }>;
  searchParams: Promise<Query>;
}) {
  const [{ player }, raw] = await Promise.all([params, searchParams]);
  if (player !== "hero" && !isUuid(player)) notFound();
  const repo = await statistics();
  const [identities, data, options] = await Promise.all([
    repo.studyIdentities(player === "hero" ? [] : [player]),
    repo.study(studyFilters(raw), "player", [player], profileKeys),
    repo.options(),
  ]);
  const identity = identities[0];
  if (player !== "hero" && !identity) notFound();
  const path = "/players/" + player;
  const query = { ...raw, player: player === "hero" ? undefined : player };
  const report = studyGroups(data, profileKeys).get(player) ?? emptyGroup;
  const name = identity?.alias ?? identity?.source_key ?? "Hero profile";
  const designation = identity
    ? `${identity.hero ? "Hero identity" : "Historical opponent"} · ${identity.namespace}`
    : "Your hero seats across recorded sources";
  const metric = (key: string) => report.metrics.find((r) => r.metric === key);
  const scope = { player, back: "profile" };
  return (
    <div className="mx-auto min-w-0 max-w-7xl space-y-4">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">{name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{designation}</p>
        <p className="mt-1 text-xs text-muted-foreground capitalize">
          {typeof raw.mode === "string" &&
          ["cash", "tournament"].includes(raw.mode)
            ? raw.mode
            : "All game types"}{" "}
          · {studyFilters(raw).from ? String(raw.from) : "Any date"}
          {studyFilters(raw).through ? ` through ${raw.to}` : ""}
        </p>
      </header>
      <StudyNav path={path} query={query} />
      <StudyFilters
        path={path}
        query={{ ...query, player: undefined }}
        sessions={options.sessions.map((s) => [
          s.id,
          s.label ?? "Unnamed session",
        ])}
      />
      <SampleNote query={query} />
      <Card className="flex flex-wrap items-center gap-x-6 gap-y-2 p-3 text-sm">
        <div>
          <span className="font-semibold tabular-nums">
            {report.recorded.toString()}
          </span>{" "}
          recorded
        </div>
        <div>
          <span className="font-semibold tabular-nums">
            {report.eligible.toString()}
          </span>{" "}
          eligible
        </div>
        <p className="text-xs text-muted-foreground">
          {report.sample.coverage
            .map((c) => `${coverageLabel[c.coverage]} ${c.count}`)
            .join(" · ") || "Coverage unavailable"}
        </p>
        <Link
          href={studyUrl("/players/hands", query, scope)}
          className="text-sm text-primary underline"
        >
          Browse supporting hands
        </Link>
        <Link
          href={replayUrl(query, {
            ...scope,
            queue: "study",
            origin: "player",
            page: undefined,
          })}
          className="inline-flex min-h-11 items-center text-sm text-primary underline"
        >
          Replay historical hands
        </Link>
        {identity && !identity.hero && (
          <Link
            href={studyUrl("/players/compare", query, {
              opponent1: identity.id,
              player: undefined,
            })}
            className={buttonVariants("outline", "min-h-9")}
          >
            Compare with hero
          </Link>
        )}
      </Card>
      <StudyStatus status={data.status} />
      {report.recorded === 0n ? (
        <Card className="p-5 text-sm text-muted-foreground">
          No hands match this profile and filters. Completed live sessions and
          imported hands appear here when available.
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {["vpip", "pfr", "three_bet", "rfi", "cbet_flop", "wtsd"].map(
              (key) => (
                <MetricDetails
                  key={key}
                  result={metric(key)}
                  query={query}
                  scope={scope}
                  card
                />
              ),
            )}
          </div>
          <div className="grid items-start gap-3 lg:grid-cols-2">
            {Object.entries(profileGroups).map(([label, keys]) => (
              <Card key={label}>
                <details open={label === "Core statistics" || undefined}>
                  <summary className="cursor-pointer p-3 text-sm font-semibold">
                    {label}
                  </summary>
                  {label === "Financial performance" && (
                    <p className="px-3 pb-2 text-xs text-muted-foreground">
                      Reconciled result coverage only. Each cash currency or
                      tournament chip unit is listed separately.
                    </p>
                  )}
                  {report.metrics
                    .filter((metric) =>
                      keys.some((key) => key === metric.metric),
                    )
                    .map((result) => (
                      <div
                        key={result.metric + "/" + result.unit}
                        className="border-t border-border px-3 py-2"
                      >
                        <MetricDetails
                          result={result}
                          query={query}
                          scope={scope}
                        />
                      </div>
                    ))}
                </details>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
