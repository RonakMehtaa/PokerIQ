import { library } from "@/application/poker/library/http";
import { notFound } from "next/navigation";
import { replayDetail } from "@/application/poker/replay/http";
import { isUuid } from "@/application/poker/imports/model";
import { blankBuilder, builderSeed } from "@/application/poker/library/seed";
import { freshTable } from "@/application/poker/library/text-entry";
import { DetailedBuilder } from "@/components/library/builder";

export const metadata = { title: "Hand Lab" };
export default async function Lab({
  searchParams,
}: {
  searchParams: Promise<{ hand?: string; revision?: string }>;
}) {
  const { hand, revision } = await searchParams;
  if (hand && (!isUuid(hand) || !isUuid(revision))) notFound();
  const detail = hand ? await replayDetail(hand, revision) : null;
  if (hand && !detail) notFound();
  const { owner } = await library();
  const seed = detail ? builderSeed(detail.input.hand, []) : null;
  return (
    <DetailedBuilder
      key={owner + (revision ?? "")}
      copy={
        seed
          ? {
              ...seed,
              complete: false,
              pots: [],
              seats: seed.seats.map((s) => ({ ...s, end: "" })),
            }
          : undefined
      }
      lab
      owner={owner}
      id="study"
      expected={null}
      initial={freshTable(blankBuilder, 6, "200")}
      sessions={[]}
      tournaments={[]}
      imported={false}
    />
  );
}
