export const diagnosticVersion = "session-comparison-1";
export const familyDefinition =
  "Eligible binary metrics in the selected category and sample pair";
export const correction = "Benjamini–Yekutieli";
export const resamples = 8192;
export const maximumSessions = 200;
export const thresholds = {
  opportunities: 100,
  sessions: 12,
  coverage: 0.85,
  material: 0.05,
};
export type Thresholds = typeof thresholds;
export type Interval = readonly [number, number];
export type Cluster = { id: string; n: number; d: number };
export type Evidence = {
  n: number;
  d: number;
  hands: number;
  ready: number;
  pending: number;
  failed: number;
  selective: number;
  clusters: Cluster[];
  clusterCount: number;
  reasons: Record<string, number>;
};
export type Context = {
  overlap: number;
  sameBasis: boolean;
  descriptive: boolean;
  conditioned: boolean;
  differences: {
    dimension: string;
    distance: number;
    a: Record<string, number>;
    b: Record<string, number>;
  }[];
};
export type State =
  | "sufficient"
  | "descriptive"
  | "insufficient_sample"
  | "insufficient_coverage"
  | "incompatible"
  | "pending"
  | "unsupported"
  | "no_material_difference";
export const states: Record<State, string> = {
  sufficient: "Sufficient evidence for comparison",
  descriptive: "Descriptive observation only",
  insufficient_sample: "Insufficient sample",
  insufficient_coverage: "Insufficient coverage",
  incompatible: "Incompatible reference sample",
  pending: "Pending evidence",
  unsupported: "Unsupported calculation",
  no_material_difference: "No material observed difference",
};
const valid = (n: number, d: number) =>
  Number.isSafeInteger(n) &&
  Number.isSafeInteger(d) &&
  d > 0 &&
  n >= 0 &&
  n <= d;
export function wilson(n: number, d: number): Interval | null {
  if (!valid(n, d)) return null;
  const z = 1.959963984540054,
    z2 = z * z,
    p = n / d,
    den = 1 + z2 / d;
  const center = (p + z2 / (2 * d)) / den,
    radius = (z * Math.sqrt((p * (1 - p)) / d + z2 / (4 * d * d))) / den;
  return [
    n === 0 ? 0 : Math.max(0, center - radius),
    n === d ? 1 : Math.min(1, center + radius),
  ];
}
export function adjustment(pValues: number[], method: "by" | "bh" = "by") {
  if (pValues.some((p) => !Number.isFinite(p) || p < 0 || p > 1))
    throw new RangeError("Probabilities must be within [0,1].");
  const ranked = pValues
    .map((p, id) => ({ p, id }))
    .sort((a, b) => a.p - b.p || a.id - b.id);
  const factor =
    ranked.length *
    (method === "by" ? ranked.reduce((sum, _, i) => sum + 1 / (i + 1), 0) : 1);
  let next = 1;
  const result: number[] = [];
  for (let i = ranked.length - 1; i >= 0; i--) {
    next = Math.min(next, (ranked[i].p * factor) / (i + 1));
    result[ranked[i].id] = next;
  }
  return result;
}
function generator(seed: string) {
  let x = 2166136261;
  for (const c of seed) x = Math.imul(x ^ c.charCodeAt(0), 16777619);
  if (x === 0) x = 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
}
function endpoints(draws: Float64Array): Interval {
  draws.sort();
  return [
    draws[Math.floor((draws.length - 1) * 0.025)],
    draws[Math.ceil((draws.length - 1) * 0.975)],
  ];
}
function sampledRate(clusters: Cluster[], random: () => number) {
  let n = 0,
    d = 0;
  for (let i = 0; i < clusters.length; i++) {
    const value = clusters[Math.floor(random() * clusters.length)];
    n += value.n;
    d += value.d;
  }
  return n / d;
}
export function clusterBootstrap(
  a: Cluster[],
  b: Cluster[],
  target: number,
  seed: string,
  iterations = resamples,
) {
  const order = (x: Cluster, y: Cluster) =>
    x.id < y.id ? -1 : x.id > y.id ? 1 : 0;
  const aa = [...a].sort(order),
    bb = [...b].sort(order);
  const random = generator(seed);
  const drawsA = new Float64Array(iterations),
    drawsB = new Float64Array(iterations),
    differences = new Float64Array(iterations);
  let tail = 0;
  for (let i = 0; i < iterations; i++) {
    drawsA[i] = sampledRate(aa, random);
    drawsB[i] = sampledRate(bb, random);
    differences[i] = drawsA[i] - drawsB[i];
    if (Math.abs(differences[i] - target) >= Math.abs(target) - 1e-12) tail++;
  }
  return {
    a: endpoints(drawsA),
    b: endpoints(drawsB),
    difference: endpoints(differences),
    p: (tail + 1) / (iterations + 1),
    iterations,
    seed,
  };
}
export function sensitivity(a: Evidence, b: Evidence) {
  if (!a.d || !b.d) return null;
  const observed = a.n / a.d - b.n / b.d;
  const estimates = [
    ...a.clusters.flatMap((c) =>
      a.d > c.d ? [(a.n - c.n) / (a.d - c.d) - b.n / b.d] : [],
    ),
    ...b.clusters.flatMap((c) =>
      b.d > c.d ? [a.n / a.d - (b.n - c.n) / (b.d - c.d)] : [],
    ),
  ];
  const sessionDifferences = [
    ...a.clusters.map((c) => c.n / c.d - b.n / b.d),
    ...b.clusters.map((c) => a.n / a.d - c.n / c.d),
  ];
  const concentration = Math.max(
    0,
    ...a.clusters.map((c) => c.d / a.d),
    ...b.clusters.map((c) => c.d / b.d),
  );
  return {
    concentration,
    min: estimates.length ? Math.min(...estimates) : null,
    max: estimates.length ? Math.max(...estimates) : null,
    agreeing: sessionDifferences.filter(
      (d) => Math.sign(d) === Math.sign(observed),
    ).length,
    compared: sessionDifferences.length,
    unstable:
      observed !== 0 &&
      estimates.some(
        (d) =>
          Math.sign(d) !== Math.sign(observed) ||
          Math.abs(d) < Math.abs(observed) / 2,
      ),
  };
}
export function totalVariation(
  a: Record<string, number>,
  b: Record<string, number>,
) {
  const sum = (x: Record<string, number>) =>
    Object.values(x).reduce((acc, n) => acc + n, 0);
  const da = sum(a),
    db = sum(b);
  if (!da || !db) return 0;
  return (
    [...new Set([...Object.keys(a), ...Object.keys(b)])].reduce(
      (distance, key) =>
        distance +
        Math.abs(
          (Object.hasOwn(a, key) ? a[key] : 0) / da -
            (Object.hasOwn(b, key) ? b[key] : 0) / db,
        ),
      0,
    ) / 2
  );
}
const coverage = (e: Evidence) => (e.hands ? e.ready / e.hands : 0);
const completeClusters = (e: Evidence) =>
  e.clusters.length === e.clusterCount &&
  e.clusters.every((c) => valid(c.n, c.d)) &&
  e.clusters.reduce((sum, c) => sum + c.d, 0) === e.d;
const variability = (e: Evidence) =>
  new Set(e.clusters.map((c) => c.n / c.d)).size >= 2;
export type RateInput = {
  id: string;
  a: Evidence;
  b: Evidence | null;
  manual?: number;
  seed: string;
};
export type Diagnostic = ReturnType<typeof compare>;
export function compare(
  input: RateInput,
  context: Context,
  minimum: Thresholds = thresholds,
) {
  const { a, b, manual } = input;
  const pa = valid(a.n, a.d) ? a.n / a.d : null;
  const pb = b ? (valid(b.n, b.d) ? b.n / b.d : null) : (manual ?? null);
  const delta = pa !== null && pb !== null ? pa - pb : null;
  const effect =
    pa !== null && pb !== null
      ? 2 * (Math.asin(Math.sqrt(pa)) - Math.asin(Math.sqrt(pb)))
      : null;
  const relative = delta !== null && pb !== null && pb > 0 ? delta / pb : null;
  const coverageA = coverage(a),
    coverageB = b ? coverage(b) : null;
  const sessionSensitivity = b ? sensitivity(a, b) : null;
  const sharedSessions = b
    ? new Set(a.clusters.map((x) => x.id)).size +
      b.clusters.length -
      new Set([...a.clusters, ...b.clusters].map((x) => x.id)).size
    : 0;
  const limits: string[] = [];
  if (context.overlap) limits.push("The samples share hand revisions.");
  if (sharedSessions)
    limits.push("The samples include some of the same sessions.");
  if (context.conditioned)
    limits.push("An action or outcome filter conditions the sample.");
  if (context.descriptive)
    limits.push("The selected sampling basis describes recorded hands.");
  if (context.differences.some((d) => d.distance >= 0.25))
    limits.push(
      "The samples have substantially different composition on at least one dimension.",
    );
  if (!b)
    limits.push("A user-defined value has no underlying reference sample.");
  if (sessionSensitivity && sessionSensitivity.concentration >= 0.35)
    limits.push(
      "One session supplies at least 35% of a sample’s opportunities.",
    );
  let state: State;
  let test: ReturnType<typeof clusterBootstrap> | null = null;
  if (!context.sameBasis && b) state = "incompatible";
  else if ((a.d && !valid(a.n, a.d)) || (b?.d && !valid(b.n, b.d)))
    state = "unsupported";
  else if (
    (a.hands > 0 && coverageA < minimum.coverage) ||
    (b && b.hands > 0 && coverageB! < minimum.coverage)
  )
    state = a.pending || b?.pending ? "pending" : "insufficient_coverage";
  else if (a.d < minimum.opportunities || (b && b.d < minimum.opportunities))
    state = a.pending || b?.pending ? "pending" : "insufficient_sample";
  else if (!b) state = "descriptive";
  else {
    if (!completeClusters(a) || !completeClusters(b))
      limits.push(
        "Some opportunities have no usable session cluster, or the cluster limit was reached.",
      );
    if (a.clusterCount < minimum.sessions || b.clusterCount < minimum.sessions)
      limits.push("One or both samples have too few contributing sessions.");
    if (!variability(a) || !variability(b))
      limits.push(
        "Session rates provide too little observed variation for resampling.",
      );
    if (limits.length)
      state =
        delta !== null && Math.abs(delta) < minimum.material
          ? "no_material_difference"
          : "descriptive";
    else {
      test = clusterBootstrap(a.clusters, b.clusters, delta!, input.seed);
      state =
        Math.abs(delta!) < minimum.material
          ? "no_material_difference"
          : "sufficient";
    }
  }
  if (sessionSensitivity?.unstable)
    limits.push(
      "Removing one contributing session materially changes the difference.",
    );
  return {
    id: input.id,
    version: diagnosticVersion,
    state,
    observed: pa,
    reference: pb,
    delta,
    relative,
    effect,
    a,
    b,
    coverageA,
    coverageB,
    wilsonA: wilson(a.n, a.d),
    wilsonB: b ? wilson(b.n, b.d) : null,
    sessionSensitivity,
    sharedSessions,
    limits,
    test,
    adjusted: null as number | null,
    family: 0,
  };
}
export function compareFamily(
  inputs: RateInput[],
  context: Context,
  minimum: Thresholds = thresholds,
) {
  const results = inputs.map((input) => compare(input, context, minimum));
  const eligible = results.filter((result) => result.test);
  const adjusted = adjustment(eligible.map((result) => result.test!.p));
  eligible.forEach((result, i) => {
    result.adjusted = adjusted[i];
  });
  return results.map((result) => ({ ...result, family: eligible.length }));
}
