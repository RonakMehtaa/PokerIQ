import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { library } from "@/application/poker/library/http";
import { blankBuilder, builderSeed } from "@/application/poker/library/seed";
import { LiveRepository } from "@/data/supabase/live-repository";
import { DetailedBuilder } from "@/components/library/builder";
import { isUuid } from "@/application/poker/imports/model";
import type { LiveDraft } from "@/application/poker/live/model";
export const metadata = { title: "Detailed hand builder" };
export default async function BuildPage({
  searchParams,
}: {
  searchParams: Promise<{ hand?: string }>;
}) {
  const { hand } = await searchParams;
  if (hand && !isUuid(hand)) notFound();
  const { repo, owner, db } = await library();
  const [existing, sessions, options] = await Promise.all([
    hand ? repo.detail(hand) : null,
    new LiveRepository(db).list(),
    repo.options(),
  ]);
  if (hand && !existing) notFound();
  const live = existing?.live;
  const quick =
    live && typeof live === "object" && !Array.isArray(live)
      ? (live.draft as unknown as LiveDraft)
      : undefined;
  const draft = existing
    ? builderSeed(existing.hand, existing.aliases, quick)
    : blankBuilder;
  return (
    <DetailedBuilder
      owner={owner}
      id={hand ?? randomUUID()}
      expected={existing?.row.revision_id ?? null}
      initial={draft}
      sessions={sessions.map((s) => ({
        ...s,
        tournamentId:
          options.sessions.find((o) => o.id === s.id)?.tournament_id ?? null,
      }))}
      tournaments={options.tournaments}
      imported={existing?.hand.provenance.origin === "import"}
    />
  );
}
