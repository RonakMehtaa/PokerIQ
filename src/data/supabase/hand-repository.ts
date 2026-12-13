import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  HandRevisionReader,
  HandRevisionWriter,
  PublishHandRevision,
} from "@/application/poker/repository";
import type { Hand } from "@/domain/poker/hand";
import type { Database, Json } from "./database.types";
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

  async graphs(revisions: string[]) {
    if (!revisions.length) return new Map<string, Hand>();
    const payload = rows(
      await this.client.rpc("poker_revision_graphs", {
        p_revisions: revisions,
      }),
    );
    const graphs = payload as unknown as Parameters<typeof decodeRevision>[0][];
    return new Map(
      graphs.flatMap((graph) =>
        graph.revision.id
          ? [[graph.revision.id, decodeRevision(graph)] as const]
          : [],
      ),
    );
  }

  async findRevision(handId: string, revisionId?: string) {
    const result = await this.client
      .from("hands")
      .select("active_revision_id")
      .eq("id", handId)
      .maybeSingle();
    if (result.error)
      throw new Error("Canonical hand storage could not be read.");
    if (!result.data?.active_revision_id) return null;
    const requested = revisionId ?? result.data.active_revision_id;
    const hand = (await this.graphs([requested])).get(requested);
    return hand?.id === handId ? hand : null;
  }
}
