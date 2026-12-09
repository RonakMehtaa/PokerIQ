import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  HandRevisionReader,
  HandRevisionWriter,
  PublishHandRevision,
} from "@/application/poker/repository";
import type { Hand } from "@/domain/poker/hand";
import type { Database, Json, Tables } from "./database.types";
import { decodeRevision, encodeRevision } from "./poker-mapping";
import { serializeHistoryValue } from "@/application/poker/parsing";

export type PokerClient = SupabaseClient<Database>;

export function jsonEvidence(value: unknown): Json {
  return JSON.parse(serializeHistoryValue(value)) as Json;
}

export function encodePublication(
  hand: Hand,
  idempotencyKey: string,
  confirmedPositions = false,
) {
  const revisionId = randomUUID();
  const encoded = encodeRevision(hand, {
    revisionId,
    revisionNumber: 1,
    previousRevisionId: null,
    idempotencyKey,
    confirmedPositions,
    potIds: new Map(hand.pots.map((pot) => [pot.index, randomUUID()])),
  });
  return { ...encoded, revision: { ...encoded.revision, id: revisionId } };
}

function rows<T>(response: { data: T | null; error: unknown }): NonNullable<T> {
  if (response.error || response.data == null)
    throw new Error("Canonical hand storage could not be read.");
  return response.data;
}

export class SupabaseHandRepository
  implements HandRevisionReader, HandRevisionWriter
{
  constructor(private readonly client: PokerClient) {}

  async publishRevision(command: PublishHandRevision) {
    const evidence = encodePublication(command.hand, command.idempotencyKey);
    const result = await this.client.rpc("publish_poker_revision", {
      p_evidence: jsonEvidence(evidence),
      ...(command.expectedActiveRevisionId
        ? { p_expected: command.expectedActiveRevisionId }
        : {}),
    });
    if (result.error || !result.data)
      throw new Error("Canonical hand publication failed.");
    return { handId: result.data, revisionId: evidence.revision.id };
  }

  async findActiveHand(handId: string) {
    return this.findRevision(handId);
  }

  async findRevision(handId: string, revisionId?: string) {
    const result = await this.client
      .from("hands")
      .select()
      .eq("id", handId)
      .maybeSingle();
    if (result.error)
      throw new Error("Canonical hand storage could not be read.");
    const hand = result.data;
    if (!hand?.active_revision_id) return null;
    const id = revisionId ?? hand.active_revision_id;
    const requestedRevision = await this.client
      .from("hand_revisions_exact")
      .select()
      .eq("id", id)
      .eq("hand_id", handId)
      .maybeSingle();
    if (requestedRevision.error)
      throw new Error("Canonical revision could not be read.");
    if (!requestedRevision.data) return null;
    const revision: Tables<"hand_revisions_exact"> = requestedRevision.data;
    const [
      source,
      seats,
      events,
      eventTail,
      cards,
      pots,
      eligibility,
      awards,
      diagnostics,
      diagnosticTail,
    ] = await Promise.all([
      revision.source_record_id === null
        ? null
        : this.client
            .from("source_records")
            .select()
            .eq("id", revision.source_record_id)
            .single(),
      this.client.from("hand_seats_exact").select().eq("revision_id", id),
      this.client
        .from("hand_events_exact")
        .select()
        .eq("revision_id", id)
        .order("sequence")
        .range(0, 999),
      this.client
        .from("hand_events_exact")
        .select()
        .eq("revision_id", id)
        .order("sequence")
        .range(1000, 1023),
      this.client.from("observed_cards").select().eq("revision_id", id),
      this.client.from("pots_exact").select().eq("revision_id", id),
      this.client.from("pot_eligibility").select().eq("revision_id", id),
      this.client.from("pot_awards_exact").select().eq("revision_id", id),
      this.client
        .from("import_diagnostics")
        .select()
        .eq("revision_id", id)
        .order("id")
        .range(0, 999),
      this.client
        .from("import_diagnostics")
        .select()
        .eq("revision_id", id)
        .order("id")
        .range(1000, 1023),
    ]);
    return decodeRevision({
      hand,
      revision,
      sourceRecord: source === null ? null : rows(source),
      seats: rows(seats),
      events: [...rows(events), ...rows(eventTail)],
      cards: rows(cards),
      pots: rows(pots),
      eligibility: rows(eligibility),
      awards: rows(awards),
      diagnostics: [...rows(diagnostics), ...rows(diagnosticTail)],
    });
  }
}
