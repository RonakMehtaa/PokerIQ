import "server-only";
import { createHash, createHmac } from "node:crypto";
import {
  jsonEvidence,
  SupabaseHandRepository,
  type PokerClient,
} from "./hand-repository";
import { buildRevisionInput } from "./statistics-repository";
import { coverageKinds } from "@/domain/poker/statistics/model";
import {
  adjustmentVersion,
  bettingLock,
  calculateAdjustment,
} from "@/domain/poker/math/adjustment";
import { equityVersion } from "@/domain/poker/equity/calculate";
import type {
  VarianceReport,
  VarianceRow,
} from "@/application/poker/math/report";

const parse = (value: unknown) => JSON.stringify(jsonEvidence(value));
const hash = (value: unknown) =>
  createHash("sha256").update(parse(value)).digest("hex");

export class AdjustmentRepository {
  constructor(
    private readonly db: PokerClient,
    private readonly owner: string,
  ) {}

  async report(filters: Record<string, string>, group: string) {
    const result = await this.db.rpc("all_in_report", {
      p_filters: jsonEvidence(filters),
      p_group: group,
    });
    if (result.error || !result.data)
      throw new Error("Variance report is temporarily unavailable.");
    return result.data as unknown as VarianceReport;
  }
  async rows(filters: Record<string, string>, offset: number, limit: number) {
    const result = await this.db.rpc("all_in_report_rows", {
      p_filters: jsonEvidence(filters),
      p_offset: offset,
      p_limit: limit,
    });
    if (result.error || !result.data)
      throw new Error(
        "Supporting adjustment evidence is temporarily unavailable.",
      );
    return result.data as unknown as VarianceRow[];
  }
  async revision(revision: string) {
    const [run, awards] = await Promise.all([
      this.db
        .from("all_in_runs")
        .select(
          "status,reason,method,lock_street,lock_sequence,distributable:distributable::text,outcomes,seed,samples",
        )
        .eq("revision_id", revision)
        .eq("engine", equityVersion)
        .eq("definition", adjustmentVersion)
        .maybeSingle(),
      this.db
        .from("all_in_awards")
        .select(
          "seat,award:award::text,expected_micro:expected_micro::text,delta_micro:delta_micro::text,equity_n:equity_n::text,equity_d:equity_d::text",
        )
        .eq("revision_id", revision)
        .eq("engine", equityVersion)
        .eq("definition", adjustmentVersion)
        .order("seat"),
    ]);
    if (run.error || awards.error)
      throw new Error("Adjustment evidence is temporarily unavailable.");
    return run.data ? { ...run.data, awards: awards.data } : null;
  }
  async advance(retry = false, batch?: string) {
    const key = process.env.POKERIQ_ADJUSTMENT_SIGNING_KEY;
    if (!key || !/^[0-9a-f]{64}$/.test(key))
      return {
        saved: 0,
        excluded: 0,
        failed: 0,
        more: false,
        configured: false,
      };
    const queue = batch
      ? await this.db.rpc("import_all_in_pending", {
          p_batch: batch,
          p_limit: 5,
          p_engine: equityVersion,
          p_definition: adjustmentVersion,
        })
      : await this.db.rpc("all_in_queue", { p_limit: 5, p_retry: retry });
    if (queue.error) throw new Error("Could not load the adjustment queue.");
    const jobs = queue.data ?? [];
    const reader = new SupabaseHandRepository(this.db);
    const deadline = performance.now() + 8_000;
    let saved = 0,
      excluded = 0,
      failed = 0,
      processed = 0;
    for (const candidate of jobs.slice(0, 4)) {
      if (performance.now() > deadline) break;
      processed++;
      const base = {
        revision: candidate.revision_id,
        owner: this.owner,
        definition: adjustmentVersion,
        engine: equityVersion,
      };
      let payload: unknown;
      let state: "saved" | "excluded" | "failed" = "failed";
      try {
        const hand = await reader.findRevision(
          candidate.hand_id,
          candidate.revision_id,
        );
        if (!hand) continue;
        const input = buildRevisionInput(
          candidate.revision_id,
          hand,
          coverageKinds.find((c) => c === candidate.coverage) ?? "invalid",
          candidate.observed_metadata,
          candidate.observation,
        );
        const lock = bettingLock(input);
        if (lock.status === "eligible") {
          const fingerprint = hash({
            engine: equityVersion,
            definition: adjustmentVersion,
            street: lock.street,
            sequence: lock.sequence,
            distributable: lock.distributable,
            equity: lock.equityInput,
            pot: lock.above,
            seats: lock.pockets.map(({ seat, contribution, award }) => ({
              seat,
              contribution,
              award,
            })),
          });
          const adjusted = calculateAdjustment(
            lock,
            parseInt(fingerprint.slice(0, 8), 16),
          );
          payload = { ...base, ...adjusted, fingerprint, status: "ready" };
          state = "saved";
        } else {
          payload = {
            ...base,
            fingerprint: hash({ base, lock }),
            status: "excluded",
            reason:
              lock.status === "ordinary" ? "no_confirmed_all_in" : lock.reason,
          };
          state = "excluded";
        }
      } catch {
        payload = {
          ...base,
          fingerprint: hash(base),
          status: "failed",
          reason: "derivation_failed",
        };
      }
      const body = parse(payload);
      const signature = createHmac("sha256", Buffer.from(key, "hex"))
        .update(body, "utf8")
        .digest("hex");
      const result = await this.db.rpc("persist_all_in_adjustment", {
        p_payload: body,
        p_signature: signature,
      });
      if (result.error) {
        if (result.error.code === "23503") continue;
        throw new Error(
          "Adjustment evidence could not be saved. The batch can be resumed.",
        );
      }
      if (result.data) {
        if (state === "saved") saved++;
        if (state === "excluded") excluded++;
        if (state === "failed") failed++;
      }
    }
    return {
      saved,
      excluded,
      failed,
      more: jobs.length > processed,
      configured: true,
    };
  }
}
