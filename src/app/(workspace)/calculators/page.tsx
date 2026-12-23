import Link from "next/link";
import { notFound } from "next/navigation";
import { isUuid } from "@/application/poker/imports/model";
import { replayDetail } from "@/application/poker/replay/http";
import {
  historicalCards,
  type StudyCards,
} from "@/application/poker/equity/history";
import { HistoricalStudyTools } from "@/components/math/study-tools";
import { EquityCalculator } from "@/components/equity/calculator";
import type { Query } from "@/application/poker/statistics/study";

export const metadata = { title: "Calculators" };

export default async function Calculators({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const query = await searchParams;
  let study: StudyCards | undefined;
  if (query.hand !== undefined) {
    if (!isUuid(query.hand) || !isUuid(query.revision)) notFound();
    const detail = await replayDetail(query.hand, query.revision);
    if (!detail) notFound();
    const step =
      typeof query.step === "string" && /^\d{1,4}$/.test(query.step)
        ? Number(query.step)
        : 0;
    const runout =
      typeof query.runout === "string" && /^\d{1,4}$/.test(query.runout)
        ? Number(query.runout)
        : 0;
    const aliases = Object.fromEntries(
      detail.input.hand.seats.flatMap((seat) => {
        const alias = detail.aliases?.find(
          (entry) => entry.id === seat.playerId,
        );
        const name = alias?.alias ?? alias?.source_key;
        return name ? [[seat.index, name]] : [];
      }),
    );
    study = historicalCards(
      detail.input,
      step,
      query.visibility === "full",
      runout,
      aliases,
    );
  }
  return (
    <div className="mx-auto min-w-0 max-w-5xl space-y-4">
      <header>
        <h1 className="text-2xl font-semibold sm:text-3xl">Calculators</h1>
        <Link
          href="/hand-lab"
          className="inline-flex min-h-11 items-center font-medium text-primary underline"
        >
          Hand Lab · Build and analyse a study hand
        </Link>
        <h2 className="mt-1 text-lg font-medium">Hold’em equity</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Compare expected showdown pot shares for explicitly specified hands in
          post-session study.
        </p>
      </header>
      <EquityCalculator
        key={
          query.hand
            ? JSON.stringify([
                query.hand,
                query.revision,
                query.step,
                query.visibility,
                query.runout,
              ])
            : "standalone"
        }
        study={study}
      />
      <HistoricalStudyTools />
    </div>
  );
}
