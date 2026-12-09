import type { Hand } from "@/domain/poker/hand";

/** The caller must already carry the authenticated user's session. */
export interface HandRevisionReader {
  findActiveHand(handId: string): Promise<Hand | null>;
}

export type PublishHandRevision = {
  hand: Hand;
  idempotencyKey: string;
  expectedActiveRevisionId: string | null;
};

/** Implementations must create, seal, and publish a revision in one transaction. */
export interface HandRevisionWriter {
  publishRevision(
    command: PublishHandRevision,
  ): Promise<{ handId: string; revisionId: string }>;
}
