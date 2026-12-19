import { rateKeys, type Rate } from "@/domain/poker/diagnostics/definitions";
import {
  advancedKeys,
  advancedDefinitions,
  advancedVersion,
} from "@/domain/poker/statistics/advanced-model";
import {
  coreVersion,
  definitions,
  preflopMetrics,
} from "@/domain/poker/statistics/model";
import { positions } from "@/domain/poker/hand";
import { isUuid } from "@/application/poker/imports/model";

export const path = "/reports/analysis";
export const version = 1;
export const pageSize = 24;
export const postflop = ["flop", "turn", "river"] as const;
export const streets = ["preflop", ...postflop] as const;
export const actions = [
  "check",
  "bet",
  "call",
  "fold",
  "raise",
  "all_in",
] as const;
export const units = /^[A-Z]{3}:[0-6]$/;
const card = /^[2-9TJQKA][cdhs]$/;
const money = /^-?\d{1,19}(\.\d{1,6})?$/;
const fieldsForActions = [
  ...preflopMetrics,
  ...advancedKeys.filter((k) => !k.startsWith("position_af")),
];

type Field = {
  title: string;
  category: string;
  type: "text" | "number" | "date" | "list" | "contains";
  choices?: readonly string[];
  monetary?: true;
};
const field = (
  category: string,
  title: string,
  type: Field["type"] = "text",
  choices?: readonly string[],
  monetary?: true,
): Field => ({ category, title, type, choices, monetary });
const general = (
  title: string,
  type?: Field["type"],
  choices?: readonly string[],
) => field("Sample", title, type, choices);
const cardField = (
  title: string,
  type?: Field["type"],
  choices?: readonly string[],
) => field("Cards and board", title, type, choices);
const stack = (
  title: string,
  type?: Field["type"],
  choices?: readonly string[],
  monetary?: true,
) => field("Position and stack", title, type, choices, monetary);
const finance = (
  title: string,
  type?: Field["type"],
  choices?: readonly string[],
  monetary?: true,
) => field("Pot and results", title, type, choices, monetary);
export const fields: Record<string, Field> = {
  occurred_at: general("Hand date (UTC)", "date"),
  source: general("Source", "text", ["import", "live", "manual"]),
  namespace: general("Source namespace"),
  venue: general("Venue"),
  scope_day: general("Recorded calendar day", "date"),
  latest_session: general("Latest completed session"),
  session_id: general("Session identity"),
  session_name: general("Session name"),
  mode: general("Game type", "text", ["cash", "tournament"]),
  format: general("Game format"),
  currency: general("Currency"),
  unit: general("Financial unit"),
  batch: general("Import batch", "list"),
  preflop_action: general("Primary preflop action"),
  blind_response: general("Blind response"),
  opener_position: general("First recorded raiser seat", "text", positions),
  open_size: stack("First recorded raise-size bands"),
  pot_size: stack("Final pot-size bands"),
  spr_band: stack("Flop opening SPR bands"),
  blind_size: general("Big blind in minor units"),
  small_blind: general("Small blind in minor units"),
  stakes: general("Stakes (small/big in minor units)"),
  table_size: general("Table capacity", "number"),
  players: general("Recorded player identity", "list"),
  hero_id: general("Hero identity"),
  status: general("Completion status", "text", ["complete"]),
  coverage: general("Sampling classification", "text", [
    "complete_import",
    "complete_manual",
    "selective_live_hand",
    "partial_live_note",
  ]),
  reconciliation: general("Financial evidence", "text", [
    "ready",
    "pending",
    "failed",
    "excluded",
  ]),
  review: general("Review status", "text", ["reviewed", "unreviewed"]),
  tags: general("Tag", "list"),
  notes: general("Notes search", "contains"),
  hole: cardField("Exact hero hole cards (two cards; order ignored)"),
  starting: cardField("Starting-hand class"),
  shape: cardField("Starting-hand shape", "text", [
    "pair",
    "suited",
    "offsuit",
  ]),
  ...Object.fromEntries(
    postflop.flatMap((street) => [
      [street + "_cards", cardField(street + " board card", "list")],
      [
        street + "_ranks",
        cardField(street + " board rank", "list", "23456789TJQKA".split("")),
      ],
      [
        street + "_suits",
        cardField(street + " board suit", "list", ["c", "d", "h", "s"]),
      ],
      [
        street + "_pairing",
        cardField(street + " pairing", "text", ["paired", "unpaired"]),
      ],
      [
        street + "_connected",
        cardField(street + " connection", "text", ["connected", "unconnected"]),
      ],
      [street + "_high", cardField(street + " ranks T or higher", "number")],
    ]),
  ),
  texture: cardField("Flop suit texture", "text", [
    "monotone",
    "two-tone",
    "rainbow",
  ]),
  river_category: cardField("Completed board category", "text", [
    "high card",
    "pair",
    "two pair",
    "three of a kind",
    "straight",
    "flush",
    "full house",
    "four of a kind",
    "straight flush",
  ]),
  position: stack("Hero preflop position", "text", positions),
  relative: stack("Hero first flop action position", "text", [
    "ip",
    "oop",
    "first",
    "middle",
    "last",
  ]),
  depth: stack(
    "Opening effective stack bucket vs. deepest dealt-in opponent",
    "text",
    ["under20", "20to39", "40to79", "80to119", "120plus"],
  ),
  effective: stack("Starting effective stack, heads-up (BB)", "number"),
  starting_stack: stack("Hero starting stack", "number", undefined, true),
  remaining: stack(
    "Hero remaining stack at preflop close (flop deal)",
    "number",
    undefined,
    true,
  ),
  spr: stack("Heads-up flop opening SPR", "number"),
  dealt: stack("Dealt-in players", "number"),
  flop_players: stack("Players reaching flop", "number"),
  turn_players: stack("Players reaching turn", "number"),
  river_players: stack("Players reaching river", "number"),
  cohort: stack("Flop field", "text", ["heads_up", "multiway", "no_flop"]),
  pot: finance("Pot classification", "text", [
    "limped",
    "unraised",
    "single_raised",
    "three_bet",
    "four_bet_plus",
  ]),
  final_pot: finance("Final gross pot", "number", undefined, true),
  pot_bb: finance("Final gross pot (BB)", "number"),
  net: finance("Reconciled hero net", "number", undefined, true),
  result: finance("Reconciled hero outcome", "text", [
    "winning",
    "losing",
    "break-even",
  ]),
  all_in_eligible: finance("Hand eligible for all-in adjustment", "text", [
    "yes",
    "no",
  ]),
  adjustment_status: finance("All-in adjustment status", "text", [
    "ready",
    "excluded",
    "pending",
    "failed",
    "ordinary",
    "noncontender",
    "awaiting_net",
  ]),
  adjustment: finance("Covered all-in adjustment", "number", undefined, true),
  rake: finance("Known rake", "number", undefined, true),
  fees: finance("Known fees", "number", undefined, true),
  showdown: finance("Hero showdown status", "text", [
    "showdown",
    "no-showdown",
  ]),
  street: general("Deepest recorded betting street", "text", streets),
  street_action: field(
    "Recorded actions",
    "Hero action occurrence",
    "list",
    streets.flatMap((s) => actions.map((a) => s + ":" + a)),
  ),
  checked_through_flop: field(
    "Recorded actions",
    "Flop checked through and turn bet recorded",
    "text",
    ["yes", "no"],
  ),
  walk: field("Recorded actions", "Hero received a preflop walk", "text", [
    "yes",
    "no",
  ]),
  ...Object.fromEntries(
    fieldsForActions.map((k) => [
      "e:" + k,
      field(
        "Evidence-backed actions",
        k in definitions
          ? definitions[k as keyof typeof definitions].title
          : advancedDefinitions[k as keyof typeof advancedDefinitions].title,
        "list",
        ["positive", "negative", "opportunity"],
      ),
    ]),
  ),
  "e:call_three_bet": field(
    "Evidence-backed actions",
    "Called a faced 3-bet",
    "list",
    ["positive", "negative", "opportunity"],
  ),
  "e:call_cbet_street": field(
    "Evidence-backed actions",
    "Called continuation bet by street",
    "list",
    postflop.map((s) => s + ":positive"),
  ),
  "e:raise_cbet_street": field(
    "Evidence-backed actions",
    "Raised continuation bet by street",
    "list",
    postflop.map((s) => s + ":positive"),
  ),
  "e:fold_check_raise_street": field(
    "Evidence-backed actions",
    "Faced check-raise by street",
    "list",
    postflop.map((s) => s + ":opportunity"),
  ),
};

export const operators = {
  eq: "is",
  ne: "is not",
  in: "is any of",
  not_in: "is none of",
  range: "between (inclusive)",
  gt: "greater than",
  lt: "less than",
  contains: "contains",
  known: "is known",
  unknown: "is unknown",
} as const;
export type Operator = keyof typeof operators;
export type FilterOptions = Record<string, { value: string; label: string }[]>;
export const allowedOps = (type: Field["type"]): Operator[] =>
  type === "number" || type === "date"
    ? ["eq", "ne", "range", "gt", "lt", "known", "unknown"]
    : type === "contains"
      ? ["contains", "known", "unknown"]
      : ["eq", "ne", "in", "not_in", "known", "unknown"];

export type Step = {
  street: (typeof streets)[number];
  actor: "hero" | "opponent" | "any";
  action: (typeof actions)[number];
};
export type Condition = {
  field: string;
  op: Operator;
  values: string[];
  unit?: string;
};
export type Sequence = { sequence: Step[]; consecutive: boolean };
export type Group = { join: "and" | "or"; nodes: Node[]; not?: boolean };
export type Node = Group | Condition | Sequence;
export type Sample = {
  version: 1;
  population: "representative" | "descriptive";
  filter: Group;
};
export const dimensions = {
  month: "Month (UTC)",
  day: "Day (UTC)",
  source: "Source",
  venue: "Venue",
  session_name: "Session",
  stakes: "Stakes",
  position: "Position",
  starting: "Starting hand",
  depth: "Effective stack bucket",
  pot: "Pot classification",
  texture: "Flop suit texture",
  street: "Deepest recorded street",
  table_size: "Table capacity",
  cohort: "Flop field",
  showdown: "Showdown",
  adjustment_status: "All-in coverage",
  coverage: "Sampling classification",
  relative: "First flop action position",
  preflop_action: "Primary preflop action",
  blind_response: "Blind response",
  opener_position: "First recorded raiser",
  open_size: "First recorded raise size",
  pot_size: "Final pot size",
  spr_band: "Flop opening SPR",
  flop_pairing: "Flop pairing",
  flop_connected: "Flop connectedness",
  flop_high: "Flop high ranks",
  turn_pairing: "Turn pairing",
  river_pairing: "River pairing",
} as const;
export const columns = {
  occurred_at: "Date",
  source: "Source",
  session_name: "Session",
  stakes: "Stakes",
  hero: "Hero",
  position: "Position",
  hole: "Hole cards",
  board: "Board",
  starting_stack: "Starting stack",
  effective: "Effective stack (BB)",
  pot: "Pot class",
  final_pot: "Final pot",
  net: "Actual net",
  adjusted: "Adjusted net",
  showdown: "Showdown",
  review: "Review",
  tags: "Tags",
  coverage: "Completeness",
} as const;
export const metricKeys = [
  "hands",
  "net",
  "average_net",
  "bb100",
  "showdown_net",
  "nonshowdown_net",
  "adjusted",
  "covered_adjustment",
  "average_pot_bb",
  "blind_defense_response",
  "fold_bet_flop",
  "call_bet_flop",
  "raise_bet_flop",
  "river_bet_seen",
  "call_bet_river",
  "raise_bet_river",
  "fold_bet_river",
  ...rateKeys,
] as const;
export type Metric = (typeof metricKeys)[number];
export type Dimension = keyof typeof dimensions;
export type Column = keyof typeof columns;
type MetricDefinition = {
  title: string;
  description: string;
  unit: "hands" | "rate" | "money" | "bb100";
  aggregation: "count" | "sum" | "ratio" | "bb100";
  evidence: string;
  version: string;
  numerator: string;
  denominator: string;
  basis: "none" | "reconciled ledger" | "covered runout";
  representative: boolean;
  availability: string;
  dimensions: readonly Dimension[];
};
function metric(
  title: string,
  description: string,
  unit: MetricDefinition["unit"],
  aggregation: MetricDefinition["aggregation"],
  evidence: string,
  definition: string,
  numerator: string,
  denominator: string,
  basis: MetricDefinition["basis"] = "none",
): MetricDefinition {
  return {
    title,
    description,
    unit,
    aggregation,
    evidence,
    version: definition,
    numerator,
    denominator,
    basis,
    representative: unit === "rate",
    availability:
      unit === "hands" ? "All matching hands" : "Requires qualifying evidence",
    dimensions: Object.keys(dimensions) as Dimension[],
  };
}
const percent = (
  id:
    | Rate
    | "fold_bet_flop"
    | "call_bet_flop"
    | "raise_bet_flop"
    | "call_bet_river"
    | "raise_bet_river"
    | "fold_bet_river",
  description: string,
) =>
  metric(
    id in definitions
      ? definitions[id as keyof typeof definitions].title
      : advancedDefinitions[id as keyof typeof advancedDefinitions].title,
    description,
    "rate",
    "ratio",
    id,
    id in definitions ? coreVersion : advancedVersion,
    "Positive observations",
    "Eligible opportunities",
  );
const reconciled = (
  title: string,
  description: string,
  key: string,
  method: "sum" | "ratio" = "sum",
) =>
  metric(
    title,
    description,
    "money",
    method,
    key,
    coreVersion,
    "Net awards less wagers, including returns",
    "Eligible hands",
    "reconciled ledger",
  );
export const metrics: Record<Metric, MetricDefinition> = {
  ...(Object.fromEntries(
    rateKeys.map((key) => [
      key,
      percent(key, "Observed outcomes among eligible opportunities"),
    ]),
  ) as Record<Rate, MetricDefinition>),
  hands: metric(
    "Matching hands",
    "Completed hands in the sample",
    "hands",
    "count",
    "active revision",
    "analysis-1",
    "Hands",
    "",
  ),
  net: reconciled("Actual net", "Reconciled net from the hero ledger", "net"),
  average_net: reconciled(
    "Average net",
    "Net per eligible hero hand",
    "average_net",
    "ratio",
  ),
  bb100: metric(
    "BB/100",
    "Net divided by each hand’s own big blind",
    "bb100",
    "bb100",
    "bb100",
    coreVersion,
    "Big blinds won",
    "Eligible cash hands",
    "reconciled ledger",
  ),
  vpip: percent("vpip", "Voluntary preflop contribution"),
  pfr: percent("pfr", "Observed voluntary preflop raise"),
  three_bet: percent(
    "three_bet",
    "Full preflop raises from level two to level three",
  ),
  cbet_flop: percent(
    "cbet_flop",
    "Opens flop betting at a qualifying decision",
  ),
  wtsd: percent("wtsd", "Known hero showdown after seeing a flop"),
  blind_defense_response: metric(
    "Blind defense",
    "Recorded call or raise against a documented steal",
    "rate",
    "ratio",
    "first steal response",
    "analysis-1",
    "Calls and raises",
    "Recorded fold, call or raise",
    "none",
  ),
  fold_bet_flop: percent("fold_bet_flop", "Folded to a flop bet"),
  call_bet_flop: percent("call_bet_flop", "Called a flop bet"),
  raise_bet_flop: percent("raise_bet_flop", "Raised a flop bet"),
  average_pot_bb: metric(
    "Average final pot",
    "Observed final gross pot divided by the hand’s blind",
    "bb100",
    "ratio",
    "final pot",
    "analysis-1",
    "Gross pot in BB",
    "Hands with known gross pot and blind",
    "none",
  ),
  river_bet_seen: metric(
    "River bet",
    "At least one recorded bet in a hand that reached the river",
    "rate",
    "ratio",
    "recorded river actions",
    "analysis-1",
    "Hands with a river bet",
    "Hands that reached the river with complete recorded action",
    "none",
  ),
  call_bet_river: percent("call_bet_river", "Called a river bet"),
  raise_bet_river: percent("raise_bet_river", "Raised a river bet"),
  fold_bet_river: percent("fold_bet_river", "Folded to a river bet"),
  showdown_net: reconciled(
    "Showdown net",
    "Reconciled net with confirmed hero showdown",
    "net + showdowns",
  ),
  nonshowdown_net: reconciled(
    "Non-showdown net",
    "Reconciled net with known absence of hero showdown",
    "net + showdowns",
  ),
  adjusted: metric(
    "All-in adjusted net",
    "Actual net plus covered all-in runout adjustments",
    "money",
    "sum",
    "net + signed all-in awards",
    "all-in-nlhe-1",
    "Actual net plus covered adjustment",
    "Reconciled hands",
    "covered runout",
  ),
  covered_adjustment: metric(
    "Covered adjustment",
    "Expected award minus observed award on supported all-ins",
    "money",
    "sum",
    "signed all-in awards",
    "all-in-nlhe-1",
    "Covered adjustment",
    "Adjusted hands",
    "covered runout",
  ),
};

export type Config = {
  version: 1;
  kind: "search" | "report";
  name: string;
  description: string;
  favorite: boolean;
  sample: Sample;
  compare?: Sample;
  cashOnly?: boolean;
  template?: string;
  contexts?: boolean;
  columns: Column[];
  groups: Dimension[];
  metrics: Metric[];
  sort: "date_desc" | "date_asc" | "net_desc" | "net_asc";
  groupSort: "label" | "hands_desc" | "metric_desc";
  viz: "table" | "bar" | "line" | "comparison" | "heatmap";
};
export const defaultSample: Sample = {
  version,
  population: "representative",
  filter: { join: "and", nodes: [] },
};
export const defaultConfig: Config = {
  version,
  kind: "search",
  name: "Hand Explorer",
  description: "",
  favorite: false,
  sample: defaultSample,
  columns: [
    "occurred_at",
    "source",
    "stakes",
    "position",
    "hole",
    "board",
    "net",
    "review",
  ],
  groups: [],
  metrics: [
    "hands",
    "net",
    "bb100",
    "vpip",
    "pfr",
    "three_bet",
    "cbet_flop",
    "wtsd",
  ],
  sort: "date_desc",
  groupSort: "label",
  viz: "table",
};

const is = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
function fail(message: string): never {
  throw new Error(message);
}
const member = <T extends string>(
  value: unknown,
  values: readonly T[],
): value is T =>
  typeof value === "string" && (values as readonly string[]).includes(value);
const has = <T extends object>(o: T, key: unknown): key is keyof T =>
  typeof key === "string" && Object.hasOwn(o, key);
function list<T extends string>(
  value: unknown,
  max: number,
  valid: (item: unknown) => item is T,
): T[] {
  if (
    !Array.isArray(value) ||
    value.length > max ||
    !value.every(valid) ||
    new Set(value).size !== value.length
  )
    return fail("Choose valid, unique values.");
  return value;
}
function dateValue(value: string) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(value) &&
    !value.startsWith("0000") &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
export function validateSample(value: unknown): Sample {
  if (
    !is(value) ||
    value.version !== version ||
    !member(value.population, ["representative", "descriptive"])
  )
    return fail("Unsupported sample version or sampling basis.");
  let leaves = 0,
    sequences = 0;
  function parse(node: unknown, depth: number): Node {
    if (!is(node) || depth > 4)
      return fail("A filter can have up to four levels.");
    if ("join" in node) {
      if (
        !member(node.join, ["and", "or"]) ||
        !Array.isArray(node.nodes) ||
        node.nodes.length > 12 ||
        (depth > 1 && !node.nodes.length) ||
        (node.not !== undefined && typeof node.not !== "boolean")
      )
        return fail(
          "Each nested group needs conditions and can contain up to 12 items.",
        );
      return {
        join: node.join,
        nodes: node.nodes.map((n) => parse(n, depth + 1)),
        ...(node.not ? { not: true } : {}),
      };
    }
    if (++leaves > 18) return fail("Use at most 18 conditions per sample.");
    if ("sequence" in node) {
      if (
        ++sequences > 2 ||
        !Array.isArray(node.sequence) ||
        node.sequence.length < 2 ||
        node.sequence.length > 5 ||
        typeof node.consecutive !== "boolean"
      )
        return fail("Use up to two sequences, with two to five steps each.");
      const steps: Step[] = node.sequence.map((s) => {
        if (
          !is(s) ||
          !member(s.street, streets) ||
          !member(s.actor, ["hero", "opponent", "any"]) ||
          !member(s.action, actions)
        )
          return fail(
            "Select a street, actor and action for every sequence step.",
          );
        return { street: s.street, actor: s.actor, action: s.action };
      });
      if (
        steps.some(
          (step, i) =>
            i > 0 &&
            streets.indexOf(step.street) < streets.indexOf(steps[i - 1].street),
        )
      )
        return fail("Sequence streets must follow chronological order.");
      return { sequence: steps, consecutive: node.consecutive };
    }
    if (
      !has(fields, node.field) ||
      !member(node.op, allowedOps(fields[node.field].type))
    )
      return fail("Choose a supported field and operator.");
    const f = fields[node.field];
    const op = node.op;
    const values = list(
      node.values,
      op === "in" || op === "not_in" ? 10 : op === "range" ? 2 : 1,
      (v): v is string =>
        typeof v === "string" &&
        v.trim() === v &&
        v.length > 0 &&
        v.length <= 120 &&
        !Array.from(v).some((char) => char.charCodeAt(0) < 32),
    );
    const expected =
      op === "known" || op === "unknown" ? 0 : op === "range" ? 2 : 1;
    if (
      op === "in" || op === "not_in"
        ? !values.length
        : values.length !== expected
    )
      return fail("Provide the required filter values.");
    if (
      f.monetary &&
      values.length &&
      (typeof node.unit !== "string" || !units.test(node.unit))
    )
      return fail(
        "Monetary comparisons require a cash currency and scale such as USD:2.",
      );
    const selected = values.map((v) => {
      if (
        (f.choices && !f.choices.includes(v)) ||
        (f.type === "number" && !money.test(v)) ||
        (f.type === "date" && !dateValue(v)) ||
        (["hero_id", "players", "session_id"].includes(node.field as string) &&
          !isUuid(v)) ||
        (node.field === "currency" && !/^[A-Z]{3}$/.test(v)) ||
        (node.field === "starting" && !/^[2-9TJQKA]{2}[so]?$/.test(v)) ||
        (node.field === "hole" &&
          (v.split(" ").length !== 2 ||
            !v.split(" ").every((c) => card.test(c)) ||
            new Set(v.split(" ")).size !== 2)) ||
        (String(node.field).endsWith("_cards") && !card.test(v))
      )
        return fail("Invalid value for " + f.title + ".");
      return node.field === "hole" ? v.split(" ").sort().join(" ") : v;
    });
    if (
      op === "range" &&
      (f.type === "number"
        ? Number(selected[0]) > Number(selected[1])
        : selected[0] > selected[1])
    )
      return fail("Range starts after its end.");
    return {
      field: node.field,
      op,
      values: selected,
      ...(f.monetary && values.length ? { unit: node.unit as string } : {}),
    };
  }
  const filter = parse(value.filter, 1);
  if (!("join" in filter)) return fail("The sample needs a filter group.");
  return { version, population: value.population, filter };
}

export function validateConfig(value: unknown): Config {
  if (
    !is(value) ||
    value.version !== version ||
    !member(value.kind, ["search", "report"]) ||
    typeof value.name !== "string" ||
    !value.name.trim() ||
    value.name.length > 100 ||
    typeof value.description !== "string" ||
    value.description.length > 500 ||
    typeof value.favorite !== "boolean" ||
    !member(value.sort, ["date_desc", "date_asc", "net_desc", "net_asc"]) ||
    !member(value.groupSort, ["label", "hands_desc", "metric_desc"]) ||
    !member(value.viz, ["table", "bar", "line", "comparison", "heatmap"])
  )
    return fail(
      "This configuration is invalid or uses an unavailable version.",
    );
  const group = list(value.groups, 2, (v): v is Dimension =>
    has(dimensions, v),
  );
  const selected = list(value.metrics, 13, (v): v is Metric =>
    member(v, metricKeys),
  );
  const visible = list(value.columns, 18, (v): v is Column => has(columns, v));
  const sample = validateSample(value.sample);
  const compare =
    value.compare !== undefined ? validateSample(value.compare) : undefined;
  if (!selected.length || !visible.length)
    return fail("Select at least one column and one metric.");
  if (
    value.viz === "heatmap" &&
    (group.length !== 1 || group[0] !== "starting")
  )
    return fail("Heatmaps require Starting hand as the only grouping.");
  if (
    value.viz === "line" &&
    (group.length !== 1 || !["month", "day"].includes(group[0]))
  )
    return fail("Line charts require one UTC date grouping.");
  if (value.viz === "bar" && group.length !== 1)
    return fail("Bar charts require one grouping.");
  if (value.viz === "comparison" && group.length !== 2 && !compare)
    return fail(
      "Grouped comparisons require two groupings or a comparison sample.",
    );
  if (
    value.groupSort === "metric_desc" &&
    metrics[selected[0]].unit === "money"
  )
    return fail(
      "Sort financial groups by label or hand count to keep currencies separate.",
    );
  return {
    version,
    kind: value.kind,
    name: value.name.trim(),
    description: value.description.trim(),
    favorite: value.favorite,
    sample,
    ...(compare ? { compare } : {}),
    ...(value.cashOnly === true ? { cashOnly: true } : {}),
    ...(typeof value.template === "string" &&
    /^[a-z-]{1,32}$/.test(value.template)
      ? { template: value.template }
      : {}),
    columns: visible,
    groups: group,
    metrics: selected,
    sort: value.sort,
    groupSort: value.groupSort,
    viz: value.viz,
  };
}
export function describe(node: Node): string {
  if ("join" in node)
    return node.nodes.length
      ? (node.not ? "NOT " : "") +
          "(" +
          node.nodes
            .map(describe)
            .join(node.join === "and" ? " AND " : " OR ") +
          ")"
      : "All completed hands";
  if ("sequence" in node)
    return node.sequence
      .map((s) => s.street + " " + s.actor + " " + s.action.replace("_", " "))
      .join(node.consecutive ? " immediately before " : " before ");
  return [
    fields[node.field]?.title ?? node.field,
    operators[node.op],
    node.values.join(", "),
    node.unit,
  ]
    .filter(Boolean)
    .join(" ");
}
export function conditions(node: Node): Condition[] {
  return "join" in node
    ? node.nodes.flatMap(conditions)
    : "field" in node
      ? [node]
      : [];
}
export function warnings(sample: Sample) {
  return [
    ...new Set(
      conditions(sample.filter).flatMap((n) => {
        if (n.field.startsWith("e:"))
          return [
            "This sample conditions on observed actions or opportunities. Related frequencies describe the selected hands.",
          ];
        if (
          [
            "net",
            "result",
            "showdown",
            "adjustment",
            "adjustment_status",
            "reconciliation",
          ].includes(n.field)
        )
          return [
            "This sample conditions on financial or showdown outcomes. Related metrics describe the selected hands.",
          ];
        return [];
      }),
    ),
  ];
}
