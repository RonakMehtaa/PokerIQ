import "server-only";
import type { Config, FilterOptions } from "@/application/poker/analysis/model";
import type { Drill, Report, Saved } from "@/application/poker/analysis/report";
import { ImportError } from "@/application/poker/imports/model";
import { jsonEvidence, type PokerClient } from "./hand-repository";

export class AnalysisRepository {
  constructor(
    private readonly db: PokerClient,
    private readonly owner: string,
  ) {}
  async report(
    config: Config,
    offset: number,
    limit: number,
    drill: Drill = {},
    rowsOnly = false,
    summaryProjection = false,
  ) {
    const { data, error } = await this.db.rpc("analysis_report", {
      p_config: jsonEvidence(
        summaryProjection ? { ...config, summaryProjection } : config,
      ),
      p_offset: offset,
      p_limit: limit,
      p_drill: jsonEvidence(drill),
      p_rows_only: rowsOnly,
    });
    if (error?.code === "22023" || error?.code === "54000")
      throw new ImportError(400, "analysis_limit", error.message);
    if (error?.code === "57014")
      throw new ImportError(
        503,
        "analysis_timeout",
        "The query took too long. Narrow the sample or use fewer groupings.",
      );
    if (error || !data)
      throw new ImportError(
        503,
        "analysis_query",
        "The report is temporarily unavailable.",
      );
    return data as unknown as Report;
  }
  async filterOptions(): Promise<FilterOptions> {
    const [sessions, players] = await Promise.all([
      this.db
        .from("sessions")
        .select("id,label,namespace")
        .eq("owner_id", this.owner)
        .order("started_at", { ascending: false })
        .limit(100),
      this.db
        .from("player_identities")
        .select("id,alias,source_key,namespace")
        .eq("owner_id", this.owner)
        .order("alias")
        .order("id")
        .limit(150),
    ]);
    const people =
      players.data?.map((p) => ({
        value: p.id,
        label: (p.alias ?? p.source_key) + " · " + p.namespace,
      })) ?? [];
    return {
      players: people,
      hero_id: people,
      session_id:
        sessions.data?.map((s) => ({
          value: s.id,
          label: s.label ?? s.namespace,
        })) ?? [],
    };
  }
  async saved(): Promise<Saved[]> {
    const { data, error } = await this.db
      .from("saved_report_definitions")
      .select("id,name,definition_version,definition,created_at")
      .eq("owner_id", this.owner)
      .order("created_at", { ascending: false })
      .order("id")
      .limit(200);
    if (error)
      throw new ImportError(
        503,
        "analysis_saved",
        "Saved configurations could not be loaded.",
      );
    return data;
  }
  async one(id: string): Promise<Saved> {
    const { data, error } = await this.db
      .from("saved_report_definitions")
      .select("id,name,definition_version,definition,created_at")
      .eq("id", id)
      .eq("owner_id", this.owner)
      .maybeSingle();
    if (error)
      throw new ImportError(
        503,
        "analysis_saved",
        "The saved configuration could not be loaded.",
      );
    if (!data)
      throw new ImportError(
        404,
        "analysis_saved",
        "Saved configuration unavailable.",
      );
    return data;
  }
  async save(config: Config, id?: string) {
    const rows = this.db.from("saved_report_definitions");
    const values = {
      name: config.name,
      definition_version: config.version,
      definition: jsonEvidence(config)!,
    };
    const result = await (
      id
        ? rows.update(values).eq("id", id).eq("owner_id", this.owner)
        : rows.insert(values)
    )
      .select("id")
      .maybeSingle();
    if (result.error)
      throw new ImportError(
        503,
        "analysis_saved",
        "The configuration could not be saved.",
      );
    if (!result.data)
      throw new ImportError(
        404,
        "analysis_saved",
        "Saved configuration unavailable.",
      );
    return result.data.id;
  }
  async remove(id: string) {
    const { data, error } = await this.db
      .from("saved_report_definitions")
      .delete()
      .eq("id", id)
      .eq("owner_id", this.owner)
      .select("id")
      .maybeSingle();
    if (error)
      throw new ImportError(
        503,
        "analysis_saved",
        "The configuration could not be deleted.",
      );
    if (!data)
      throw new ImportError(
        404,
        "analysis_saved",
        "Saved configuration unavailable.",
      );
  }
}
