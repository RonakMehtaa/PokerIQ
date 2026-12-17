import "server-only";
import { createHash } from "node:crypto";
import { ImportError, isUuid } from "@/application/poker/imports/model";
import {
  metrics,
  validateConfig,
  type Metric,
} from "@/application/poker/analysis/model";
import {
  family,
  simpleFinanceScope,
  validateDiagnostic,
  relatedReport,
  type Attachment,
  type DiagnosticConfig,
  type Snapshot,
  type Study,
  type StudyReview,
} from "@/application/poker/diagnostics/model";
import type { SessionReport } from "@/application/poker/finance/report";
import {
  opportunityVersion,
  savedTopic,
  topics,
  type topicConfig,
} from "@/application/poker/diagnostics/opportunities";
import { AnalysisRepository } from "./analysis-repository";
import { jsonEvidence, type PokerClient } from "./hand-repository";

const limit = (error: { code?: string; message?: string } | null) => {
  if (error?.code === "22023" || error?.code === "54000")
    throw new ImportError(
      400,
      "diagnostic_limits",
      error.message ?? "Use a smaller sample.",
    );
  if (error?.code === "57014")
    throw new ImportError(
      503,
      "diagnostic_timeout",
      "This query took too long. Use narrower dates or fewer recorded hands.",
    );
  if (error?.code === "23505")
    throw new ImportError(
      409,
      "diagnostic_duplicate",
      "That item already exists in your collection.",
    );
  if (error)
    throw new ImportError(
      503,
      "diagnostic_unavailable",
      "The study workspace is temporarily unavailable.",
    );
};
const ident = (id: unknown) => {
  if (!isUuid(id))
    throw new ImportError(400, "diagnostic_id", "Choose a valid study item.");
  return id;
};
const clean = (value: unknown, max: number, required = false) => {
  if (
    typeof value !== "string" ||
    value.length > max ||
    (required && !value.trim())
  )
    throw new Error("Check the study name or notes.");
  return value.trim();
};
export function diagnosticFingerprint(snapshot: Snapshot) {
  return createHash("md5")
    .update(
      JSON.stringify([
        snapshot.samples,
        snapshot.rates.map((r) => [
          r.sample,
          r.key,
          r.value.n,
          r.value.d,
          r.value.ready,
        ]),
        snapshot.financial,
        snapshot.quality,
      ]),
    )
    .digest("hex");
}
export class DiagnosticsRepository {
  constructor(
    private readonly db: PokerClient,
    private readonly owner: string,
  ) {}
  async snapshot(config: DiagnosticConfig) {
    const { data, error } = await this.db.rpc("study_diagnostics", {
      p_a: jsonEvidence(config.a),
      p_b: config.b ? jsonEvidence(config.b) : null!,
      p_metrics: family(config),
    });
    limit(error);
    if (!data)
      throw new ImportError(
        503,
        "diagnostic_read",
        "The selected samples could not be evaluated.",
      );
    return data as unknown as Snapshot;
  }
  async finances(config: DiagnosticConfig) {
    if (config.category !== "financial") return null;
    const a = simpleFinanceScope(config.a),
      b = config.b ? simpleFinanceScope(config.b) : null;
    const read = async (filters: Record<string, string> | null) => {
      if (!filters) return null;
      const { data, error } = await this.db.rpc("finance_session_report", {
        p_filters: jsonEvidence(filters),
        p_group: "currency",
        p_period: "month",
        p_offset: 0,
      });
      limit(error);
      const result = data as unknown as SessionReport;
      return {
        groups: result.groups,
        unit: result.unit,
        risk: result.risk,
        filters,
      };
    };
    const [observed, reference] = await Promise.all([read(a), read(b)]);
    return { observed, reference };
  }
  async list(): Promise<Study> {
    const [reviews, collections, attachments] = await Promise.all([
      this.db
        .from("study_diagnostic_reviews")
        .select(
          "id,metric,definition_version,configuration,basis_fingerprint,status,notes,collection_id,updated_at",
        )
        .eq("owner_id", this.owner)
        .order("updated_at", { ascending: false })
        .limit(100),
      this.db
        .from("study_collections")
        .select("id,name,category,notes")
        .eq("owner_id", this.owner)
        .order("name")
        .limit(100),
      this.db
        .from("study_collection_hands")
        .select(
          "id,collection_id,hand_id,hands!study_collection_hands_owner_id_hand_id_fkey(native_hand_id)",
        )
        .eq("owner_id", this.owner)
        .order("created_at", { ascending: false })
        .limit(200),
    ]);
    [reviews, collections, attachments].forEach((r) => limit(r.error));
    const attached = (attachments.data ?? []).map((row) => {
      const entry = row as unknown as Attachment & {
        hands?: { native_hand_id?: string };
      };
      return {
        id: entry.id,
        collection_id: entry.collection_id,
        hand_id: entry.hand_id,
        native: entry.hands?.native_hand_id,
      };
    });
    return {
      reviews: (reviews.data ?? []) as unknown as StudyReview[],
      collections: collections.data ?? [],
      attachments: attached,
    };
  }
  async saveOpportunity(
    config: ReturnType<typeof topicConfig>,
    fingerprint: string,
  ) {
    const table = this.db.from("study_diagnostic_reviews");
    const find = () =>
      this.db
        .from("study_diagnostic_reviews")
        .select("id,collection_id")
        .eq("owner_id", this.owner)
        .eq("definition_version", opportunityVersion)
        .eq("configuration", JSON.stringify(config))
        .maybeSingle();
    let match = await find();
    limit(match.error);
    if (!match.data) {
      const added = await table.insert({
        metric: topics[config.finding].metric,
        definition_version: opportunityVersion,
        configuration: jsonEvidence(config)!,
        basis_fingerprint: fingerprint,
      });
      if (added.error?.code !== "23505") limit(added.error);
      match = await find();
      limit(match.error);
    }
    if (!match.data) throw new Error("The study topic could not be saved.");
    return match.data;
  }

  async attachOpportunity(id: string, hand: string) {
    const lookup = await this.db
      .from("study_diagnostic_reviews")
      .select("id,collection_id,configuration")
      .eq("id", id)
      .eq("owner_id", this.owner)
      .eq("definition_version", opportunityVersion)
      .maybeSingle();
    limit(lookup.error);
    if (!lookup.data)
      throw new ImportError(
        404,
        "study_review",
        "The study topic was not found.",
      );
    let collection = lookup.data.collection_id;
    if (!collection) {
      const topic = savedTopic(lookup.data.configuration);
      const name = `${topic ? topics[topic.finding].title : "Historical study"} · ${id.slice(0, 8)}`;
      const newCollection = await this.db
        .from("study_collections")
        .insert({ name, category: "Historical study" })
        .select("id")
        .maybeSingle();
      if (newCollection.error?.code !== "23505") limit(newCollection.error);
      const existing =
        newCollection.data ??
        (
          await this.db
            .from("study_collections")
            .select("id")
            .eq("owner_id", this.owner)
            .eq("name", name)
            .maybeSingle()
        ).data;
      if (!existing) throw new Error("The collection could not be found.");
      collection = existing.id;
      const linked = await this.db
        .from("study_diagnostic_reviews")
        .update({ collection_id: collection })
        .eq("owner_id", this.owner)
        .eq("id", id);
      limit(linked.error);
    }
    return this.write({ action: "attach", hand, collection });
  }

  async write(body: Record<string, unknown>) {
    if (body.action === "save" || body.action === "report") {
      const config = validateDiagnostic(body.config),
        key = body.metric as Metric;
      if (typeof key !== "string" || !Object.hasOwn(metrics, key))
        throw new Error("Select a diagnostic metric.");
      const possible =
        config.category === "variance"
          ? ["net", "adjusted", "covered_adjustment"]
          : config.category === "financial"
            ? ["net", "showdown_net", "nonshowdown_net"]
            : config.category === "quality"
              ? ["hands"]
              : family(config);
      if (!(possible as string[]).includes(key))
        throw new Error("Choose a metric in this study category.");
      if (body.action === "report") {
        const report = validateConfig({
          ...relatedReport(config, key),
          name: clean(body.name, 100, true),
        });
        return {
          id: await new AnalysisRepository(this.db, this.owner).save(report),
        };
      }
      const fp =
        typeof body.fingerprint === "string" &&
        /^[a-f0-9]{32}$/.test(body.fingerprint)
          ? body.fingerprint
          : null;
      const { data, error } = await this.db.rpc("study_save_diagnostic", {
        p_metric: key,
        p_config: jsonEvidence(config),
        p_fingerprint: fp!,
      });
      limit(error);
      if (!data)
        throw new ImportError(
          503,
          "study_save",
          "The observation could not be saved.",
        );
      return { id: data };
    }
    if (body.action === "review") {
      const status = body.status;
      if (status !== "open" && status !== "reviewed" && status !== "dismissed")
        throw new Error("Choose an available review status.");
      const { data, error } = await this.db
        .from("study_diagnostic_reviews")
        .update({
          status,
          notes: clean(body.notes, 4000),
          collection_id:
            body.collection === null ? null : ident(body.collection),
          updated_at: new Date().toISOString(),
        })
        .eq("owner_id", this.owner)
        .eq("id", ident(body.id))
        .select("id")
        .maybeSingle();
      limit(error);
      if (!data)
        throw new ImportError(
          404,
          "study_review",
          "The study observation was not found.",
        );
      return { id: data.id };
    }
    if (body.action === "collection") {
      const values = {
        name: clean(body.name, 90, true),
        category: clean(body.category, 60),
        notes: clean(body.notes, 4000),
      };
      const rows = this.db.from("study_collections");
      const { data, error } = await (
        body.id
          ? rows
              .update(values)
              .eq("owner_id", this.owner)
              .eq("id", ident(body.id))
          : rows.insert(values)
      )
        .select("id")
        .maybeSingle();
      limit(error);
      if (!data)
        throw new ImportError(
          404,
          "study_collection",
          "The study collection was not found.",
        );
      return { id: data.id };
    }
    if (body.action === "attach") {
      const hand = ident(body.hand),
        collection = ident(body.collection);
      const { data: active, error: read } = await this.db
        .from("hand_library")
        .select("id")
        .eq("id", hand)
        .eq("owner_id", this.owner)
        .eq("status", "complete")
        .maybeSingle();
      limit(read);
      if (!active)
        throw new ImportError(
          404,
          "study_hand",
          "The completed hand was not found.",
        );
      const { error } = await this.db
        .from("study_collection_hands")
        .insert({ hand_id: hand, collection_id: collection });
      if (error?.code === "23503")
        throw new ImportError(
          404,
          "study_collection",
          "The study collection was not found.",
        );
      limit(error);
      return { saved: true };
    }
    if (body.action === "detach" || body.action === "delete_collection") {
      const table =
        body.action === "detach"
          ? "study_collection_hands"
          : "study_collections";
      const { error } = await this.db
        .from(table)
        .delete()
        .eq("id", ident(body.id))
        .eq("owner_id", this.owner);
      limit(error);
      return { saved: true };
    }
    throw new Error("Choose a study action.");
  }
}
