import { describe, expect, it } from "vitest";
import {
  emptyDraft,
  emptySettings,
  type LiveSession,
} from "@/application/poker/live/model";
import {
  maxPending,
  phaseFor,
  prepareSubmission,
  sendable,
  sessionSnapshot,
  type Vault,
} from "./model";

const session: LiveSession = {
  id: "session",
  mode: "cash",
  version: 3,
  started: "2026-12-10T00:00:00.000Z",
  ended: null,
  settings: {
    ...emptySettings,
    small: "1",
    big: "2",
    currency: "CAD",
    venue: "Private venue",
    notes: "Private note",
    initial: "200",
  },
};
const vault: Vault = {
  schema: 1,
  session: sessionSnapshot(session),
  working: null,
  queue: [],
  lastSynchronized: null,
};
const entry = {
  hand: "hand",
  draft: { ...emptyDraft(), position: "BTN" as const },
};
describe("offline submission contract", () => {
  it("preserves the staged session version and stable hand and request identities", () => {
    const row = prepareSubmission(
      vault,
      entry,
      true,
      "request",
      "2026-12-10T00:03:00.000Z",
    );
    expect(row).toMatchObject({
      hand: "hand",
      request: "request",
      version: 3,
      phase: "pending",
      attempts: 0,
      draft: { coverage: "partial_live_note" },
    });
    expect(row.defaults).toMatchObject({
      small: "1",
      big: "2",
      notes: "",
      venue: "",
      initial: "",
    });
    expect(vault.queue).toEqual([]);
    expect(() =>
      prepareSubmission({ ...vault, queue: [row] }, entry, false, "other", ""),
    ).toThrow("already pending");
    expect(() =>
      prepareSubmission(
        { ...vault, queue: Array.from({ length: maxPending }, () => row) },
        entry,
        false,
        "other",
        "",
      ),
    ).toThrow("queue is full");
  });
  it("resumes interrupted submissions while separating authentication and conflicts", () => {
    const row = prepareSubmission(
      vault,
      entry,
      false,
      "request",
      "2026-12-10T00:03:00.000Z",
    );
    expect(sendable({ ...row, phase: "synchronizing" }, false)).toBe(true);
    expect(sendable({ ...row, phase: "authentication" }, false)).toBe(false);
    expect(sendable({ ...row, phase: "authentication" }, true)).toBe(true);
    expect(sendable({ ...row, phase: "conflict" }, true)).toBe(false);
    expect([401, 403, 404, 409, 400, 503].map(phaseFor)).toEqual([
      "authentication",
      "authentication",
      "conflict",
      "conflict",
      "failed",
      "failed",
    ]);
  });
});
