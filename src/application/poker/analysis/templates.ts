import {
  analyticalScope,
  analyticalUrl,
} from "@/application/poker/analytics/scope";
import { isUuid } from "@/application/poker/imports/model";
import type { Query } from "@/application/poker/statistics/study";
import {
  conditions,
  defaultConfig,
  validateConfig,
  type Condition,
  type Config,
  type Dimension,
  type Metric,
} from "./model";

type Template = {
  category: string;
  title: string;
  description: string;
  groups: readonly Dimension[];
  metrics: readonly Metric[];
  note: string;
};
const finance = ["hands", "net", "bb100"] as const;
export const templates = {
  situation: {
    category: "Profitability",
    title: "Profitability by situation",
    description:
      "Which historical situations contributed most to your cash and tournament results?",
    groups: [
      "position",
      "starting",
      "preflop_action",
      "pot",
      "relative",
      "depth",
      "pot_size",
      "showdown",
      "stakes",
    ],
    metrics: finance,
    note: "Total net describes financial contribution. BB/100 describes covered cash hands at their own blind sizes.",
  },
  "preflop-action": {
    category: "Preflop decisions",
    title: "Preflop action profitability",
    description: "Compare the outcomes of your opens, calls and reraises.",
    groups: [
      "preflop_action",
      "position",
      "opener_position",
      "starting",
      "depth",
      "open_size",
    ],
    metrics: [...finance, "rfi", "cold_call", "three_bet", "four_bet"],
    note: "Each hand receives one primary action. Priority runs from four-bet and three-bet through limp-call, blind call, cold call, open raise and open limp. Action rates still use their own denominators.",
  },
  "blind-defense": {
    category: "Preflop decisions",
    title: "Blind defense",
    description:
      "See how you responded to documented steal raises from the small and big blinds.",
    groups: [
      "blind_response",
      "position",
      "opener_position",
      "open_size",
      "depth",
      "starting",
    ],
    metrics: [
      ...finance,
      "blind_defense_response",
      "sb_fold_steal",
      "sb_call_steal",
      "sb_raise_steal",
      "bb_fold_steal",
      "bb_call_steal",
      "bb_raise_steal",
    ],
    note: "The report covers first documented responses to steals. Fold, call and raise are exclusive hand classifications. Financial results include the forced blind and all later actions.",
  },
  "starting-hands": {
    category: "Starting hands",
    title: "Starting-hand profitability",
    description:
      "Which recorded starting-hand classes contributed to your results?",
    groups: ["starting"],
    metrics: [...finance, "vpip", "pfr", "rfi", "cold_call", "three_bet"],
    note: "Only known hole-card classes populate the 169 grid. Recorded hands with unknown classes remain in the breakdown and totals. Observed results describe your historical selection.",
  },
  position: {
    category: "Positional analysis",
    title: "Positional advantage",
    description:
      "Compare recorded results, continuation bets and aggression by first flop position.",
    groups: ["relative", "pot", "cohort", "depth"],
    metrics: [
      ...finance,
      "cbet_flop",
      "fold_cbet_flop",
      "afq",
      "wtsd",
      "fold_bet_flop",
      "call_bet_flop",
      "raise_bet_flop",
    ],
    note: "The position is set from the first flop action. The rates use their own pre-defined eligible decisions. Differences can reflect the hands selected, the opponents and the game.",
  },
  "pot-type": {
    category: "Pot and stack analysis",
    title: "Pot type analysis",
    description:
      "Compare limped, raised and reraised pots, including unknown classifications.",
    groups: ["pot", "relative", "cohort", "depth"],
    metrics: [
      ...finance,
      "average_pot_bb",
      "wtsd",
      "cbet_flop",
      "cbet_turn",
      "fold_cbet_flop",
    ],
    note: "Pot type uses full preflop raises. Unclassified hands stay visible. Average pot size uses known final gross pot amounts.",
  },
  "stack-depth": {
    category: "Pot and stack analysis",
    title: "Pot size and stack depth",
    description:
      "Compare results by final pot size, opening effective stack and supported flop SPR.",
    groups: ["pot_size", "depth", "spr_band", "pot", "position"],
    metrics: [...finance, "average_pot_bb", "rfi", "three_bet", "cbet_flop"],
    note: "Final pot size is an outcome. Opening effective stack and heads-up flop SPR describe the earlier recorded context. Final pot bins are <10, 10–<25, 25–<50, 50–<100 and 100+ BB. Flop SPR bins are <2, 2–<5, 5–<10 and 10+.",
  },
  "board-texture": {
    category: "Postflop decisions",
    title: "Board texture and betting",
    description:
      "Compare postflop decisions across the recorded flop textures and street-specific board features.",
    groups: [
      "texture",
      "flop_pairing",
      "flop_connected",
      "flop_high",
      "turn_pairing",
      "river_pairing",
    ],
    metrics: [
      "hands",
      "cbet_flop",
      "fold_cbet_flop",
      "check_raise_flop",
      "cbet_turn",
      "cbet_river",
    ],
    note: "Flop classifications use the first three known board cards. Turn and river pairing use their own street prefixes. Interpret later-street grouping as a description of that sample.",
  },
  river: {
    category: "Showdown",
    title: "River and showdown",
    description:
      "See recorded river decisions and separate showdown from non-showdown results.",
    groups: ["showdown", "relative", "pot", "cohort", "depth"],
    metrics: [
      ...finance,
      "showdown_net",
      "nonshowdown_net",
      "river_bet_seen",
      "call_bet_river",
      "raise_bet_river",
      "fold_bet_river",
      "wtsd",
      "wsd",
      "wwsf",
    ],
    note: "River bet rate counts recorded bets on river-seen hands with known action. Call, raise and fold rates are eligible responses. Open a supporting hand to use existing replay pot odds where evidence permits.",
  },
} as const satisfies Record<string, Template>;
export type TemplateId = keyof typeof templates;
export const isTemplate = (value: unknown): value is TemplateId =>
  typeof value === "string" && Object.hasOwn(templates, value);
export const templatePath = (id: TemplateId) => "/reports/historical/" + id;

const scopeMap: Record<string, string> = {
  mode: "mode",
  unit: "unit",
  currency: "currency",
  source: "source",
  session: "session_id",
  batch: "batch",
  capacity: "table_size",
  tableSize: "dealt",
  position: "position",
  pot: "pot",
  depth: "depth",
  flopCohort: "cohort",
  relative: "relative",
  flopPosition: "relative",
  flopPlayers: "flop_players",
  starting: "starting",
  small: "small_blind",
  big: "blind_size",
};
const extras = {
  action: "preflop_action",
  opener: "opener_position",
  opponent: "players",
  size: "open_size",
  potBand: "pot_size",
  sprBand: "spr_band",
} as const;
const accepted = (value: unknown, size = 40) =>
  typeof value === "string" &&
  value.length <= size &&
  /^[A-Za-z0-9_+.-]+$/.test(value)
    ? value
    : undefined;
const opField = (field: string, value: string): Condition => ({
  field,
  op: value === "unknown" ? "unknown" : "eq",
  values: value === "unknown" ? [] : [value],
});

export function makeTemplate(id: TemplateId, query: Query) {
  const preset: Template = templates[id];
  const scope = analyticalScope({ ...query, player: undefined });
  const nodes: Condition[] = [];
  const seen = new Set<string>();
  for (const [front, back] of Object.entries(scopeMap)) {
    const value = scope.params[front as keyof typeof scope.params];
    if (value && !seen.has(back)) {
      nodes.push(opField(back, value));
      seen.add(back);
    }
  }
  if (scope.params.undated) nodes.push(opField("occurred_at", "unknown"));
  else if (scope.params.from || scope.params.to)
    nodes.push({
      field: "occurred_at",
      op: "range",
      values: [
        scope.params.from ?? "0001-01-01",
        scope.params.to ?? "9999-12-31",
      ],
    });
  for (const [front, back] of Object.entries(extras)) {
    const value = accepted(query[front]);
    if (value && (front !== "opponent" || isUuid(value)))
      nodes.push(opField(back, value));
  }
  for (const [base, field] of [
    ["pot", "pot_bb"],
    ["spr", "spr"],
  ] as const) {
    const lower = accepted(query[base + "Min"]),
      upper = accepted(query[base + "Max"]);
    if (
      (lower || upper) &&
      [lower, upper].every((v) => !v || /^\d{1,5}(?:\.\d{1,3})?$/.test(v))
    ) {
      nodes.push({
        field,
        op: "range",
        values: [lower ?? "0", upper ?? "99999"],
      });
    }
  }
  if (id === "blind-defense")
    nodes.push({ field: "blind_response", op: "known", values: [] });
  const primary =
    preset.groups.find((key) => key === query.group) ?? preset.groups[0];
  const secondary = preset.groups.find(
    (key) => key === query.breakdown && key !== primary,
  );
  const groups = [
    primary,
    ...(secondary && id !== "starting-hands" ? [secondary] : []),
  ];
  const metrics =
    id === "board-texture"
      ? [
          "hands",
          ...(groups.includes("river_pairing")
            ? ["cbet_river"]
            : groups.includes("turn_pairing")
              ? ["cbet_turn"]
              : ["cbet_flop", "fold_cbet_flop", "check_raise_flop"]),
        ]
      : [...preset.metrics];
  return validateConfig({
    ...defaultConfig,
    kind: "report",
    name: preset.title,
    description: preset.description,
    template: id,
    groups,
    sample: {
      version: 1,
      population:
        scope.params.sample === "descriptive"
          ? "descriptive"
          : "representative",
      filter: {
        join: "and",
        nodes:
          nodes.length <= 12
            ? nodes
            : [
                { join: "and", nodes: nodes.slice(0, 10) },
                { join: "and", nodes: nodes.slice(10) },
              ],
      },
    },
    metrics,
    groupSort: "hands_desc",
    viz:
      id === "starting-hands"
        ? "heatmap"
        : groups.length === 1
          ? "bar"
          : "comparison",
  });
}

export function templateQuery(config: Config): Query {
  const query: Query = {
    scope: "1",
    group: config.groups[0],
    breakdown: config.groups[1],
    sample:
      config.sample.population === "descriptive" ? "descriptive" : undefined,
  };
  for (const node of conditions(config.sample.filter)) {
    if (node.field === "occurred_at") {
      if (node.op === "unknown") query.undated = "true";
      if (node.op === "range") {
        query.from =
          node.values[0] === "0001-01-01" ? undefined : node.values[0];
        query.to = node.values[1] === "9999-12-31" ? undefined : node.values[1];
      }
      continue;
    }
    if (node.field === "pot_bb" || node.field === "spr") {
      const field = node.field === "pot_bb" ? "pot" : "spr";
      query[field + "Min"] = node.values[0];
      query[field + "Max"] = node.values[1];
    }
    const front = [...Object.entries(scopeMap), ...Object.entries(extras)].find(
      ([, key]) => key === node.field,
    )?.[0];
    if (front)
      query[front] = node.op === "unknown" ? "unknown" : node.values[0];
  }
  return query;
}
export function templateHref(
  id: TemplateId,
  query: Query,
  extra: Record<string, string | undefined> = {},
) {
  const values = Object.fromEntries(
    Object.keys({
      ...extras,
      group: 0,
      breakdown: 0,
      sort: 0,
      measure: 0,
      potMin: 0,
      potMax: 0,
      sprMin: 0,
      sprMax: 0,
      cell: 0,
    }).flatMap((key) => {
      const value = accepted(query[key]);
      return value ? [[key, value]] : [];
    }),
  );
  return analyticalUrl(templatePath(id), query, {
    player: undefined,
    ...values,
    ...extra,
  });
}

export const reportedLabels: Record<string, string> = {
  four_bet: "Four-bet",
  three_bet: "Three-bet",
  open_raise: "Open raise",
  open_limp: "Open limp",
  limp_call: "Limp-call",
  cold_call: "Cold call",
  blind_call: "Blind call vs steal",
  other_voluntary: "Other voluntary entry",
  no_voluntary_entry: "No voluntary entry",
  pending: "Awaiting evidence",
  ip: "In position",
  oop: "Out of position",
  under2_5: "Under 2.5 BB",
  "2_5to3_5": "2.5–<3.5 BB",
  "3_5plus": "3.5+ BB",
  under10: "Under 10 BB",
  "10to25": "10–<25 BB",
  "25to50": "25–<50 BB",
  "50to100": "50–<100 BB",
  "100plus": "100+ BB",
  under2: "Under 2",
  "2to5": "2–<5",
  "5to10": "5–<10",
  "10plus": "10+",
};
