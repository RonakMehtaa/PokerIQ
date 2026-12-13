import {
  emptySettings,
  type LiveDraft,
  type LiveSession,
  type LiveSettings,
} from "@/application/poker/live/model";

export const maxPending = 24;
export const offlineOwnerKey = "pokeriq:offline-account:v1";
export type Phase =
  | "pending"
  | "synchronizing"
  | "synchronized"
  | "failed"
  | "conflict"
  | "authentication";
export type OfflineSession = {
  id: string;
  version: number;
  started: string;
  generation?: string | null;
  defaults: LiveSettings;
};
export type Working = { hand: string; draft: LiveDraft; editing?: string };
export type Submission = {
  hand: string;
  request: string;
  session: string;
  version: number;
  occurred: string;
  generation?: string | null;
  defaults: LiveSettings;
  draft: LiveDraft;
  phase: Exclude<Phase, "synchronized">;
  attempts: number;
  message?: string;
};
export type Vault = {
  schema: 1;
  session: OfflineSession;
  working: Working | null;
  queue: Submission[];
  lastSynchronized: string | null;
};
export const phaseLabel: Record<Phase, string> = {
  pending: "Pending synchronization",
  synchronizing: "Synchronizing",
  synchronized: "Synchronized",
  failed: "Synchronization failed",
  conflict: "Conflict requiring review",
  authentication: "Authentication required",
};

export function sessionSnapshot(session: LiveSession): OfflineSession {
  const { small, big, ante, currency, scale, capacity } = session.settings;
  return {
    id: session.id,
    version: session.version,
    started: session.started,
    defaults: { ...emptySettings, small, big, ante, currency, scale, capacity },
  };
}

export function prepareSubmission(
  vault: Vault,
  entry: Working,
  incomplete: boolean,
  request: string,
  occurred: string,
): Submission {
  if (vault.queue.length >= maxPending)
    throw new Error(
      "The 24-hand offline queue is full. Synchronize or export a pending hand before saving another.",
    );
  if (vault.queue.some((row) => row.hand === entry.hand))
    throw new Error("This hand is already pending synchronization.");
  return {
    hand: entry.hand,
    request,
    session: vault.session.id,
    version: vault.session.version,
    occurred,
    generation: vault.session.generation,
    defaults: vault.session.defaults,
    draft: {
      ...entry.draft,
      coverage: incomplete ? "partial_live_note" : "selective_live_hand",
    },
    phase: "pending",
    attempts: 0,
  };
}

export function phaseFor(status: number): Submission["phase"] {
  if (status === 401 || status === 403) return "authentication";
  if (status === 404 || status === 409) return "conflict";
  return "failed";
}
export function sendable(row: Submission, retry: boolean) {
  return (
    row.phase === "pending" ||
    row.phase === "synchronizing" ||
    (retry && (row.phase === "failed" || row.phase === "authentication"))
  );
}
