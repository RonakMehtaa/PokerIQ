import {
  compareFamily,
  totalVariation,
  type Evidence,
} from "@/domain/poker/diagnostics/engine";
import {
  conditioned,
  family,
  minimumFor,
  type DiagnosticConfig,
  type Snapshot,
} from "./model";

const empty: Evidence = {
  n: 0,
  d: 0,
  hands: 0,
  ready: 0,
  pending: 0,
  failed: 0,
  selective: 0,
  clusters: [],
  clusterCount: 0,
  reasons: {},
};
export function diagnostics(snapshot: Snapshot, config: DiagnosticConfig) {
  const map = new Map(
    snapshot.rates.map((row) => [row.sample + row.key, row.value]),
  );
  const dimensions = [...new Set(snapshot.contexts.map((c) => c.dim))];
  const differences = dimensions.map((dimension) => {
    const a =
      snapshot.contexts.find((c) => c.dim === dimension && c.sample === "a")
        ?.labels ?? {};
    const b =
      snapshot.contexts.find((c) => c.dim === dimension && c.sample === "b")
        ?.labels ?? {};
    return { dimension, a, b, distance: totalVariation(a, b) };
  });
  const digest = [
    snapshot.samples.a?.revision_fingerprint ?? "",
    snapshot.samples.b?.revision_fingerprint ?? "",
  ].join("/");
  const input = family(config).map((id) => ({
    id,
    a: map.get("a" + id) ?? empty,
    b: config.b ? (map.get("b" + id) ?? empty) : null,
    manual: config.manual?.metric === id ? config.manual.bp / 10000 : undefined,
    seed: "session-comparison-1/" + id + "/" + digest,
  }));
  return {
    differences,
    results: compareFamily(
      input,
      {
        overlap: snapshot.overlap,
        sameBasis: !config.b || config.a.population === config.b.population,
        descriptive:
          config.a.population === "descriptive" ||
          config.b?.population === "descriptive",
        conditioned:
          conditioned(config.a) || Boolean(config.b && conditioned(config.b)),
        differences,
      },
      minimumFor(config),
    ),
  };
}
export type CompletedDiagnostics = ReturnType<typeof diagnostics>;
