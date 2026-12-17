import {
  analyticalScope,
  analyticalUrl,
  type ScopeParams,
} from "@/application/poker/analytics/scope";
import type {
  MetricResult,
  StatisticsMetric,
} from "@/domain/poker/statistics/aggregate";
import type { Query } from "@/application/poker/statistics/study";
import { replayUrl } from "@/application/poker/replay/queue";

export const opportunityVersion = "historical-review-1";
export const studyPath = "/leak-analysis";

export const topics = {
  selection: {
    category: "Preflop selection",
    title: "Review first-in raises",
    metric: "rfi",
    why: "Opening opportunities let you compare the hands you raised with the hands you passed on from the same seat.",
    question:
      "Which classes did you open from each position, and what changed with table size or stack depth?",
  },
  cold: {
    category: "Cold calling",
    title: "Review calls facing an open",
    metric: "cold_call",
    why: "Calling an existing raise creates a different starting situation from opening or reraising.",
    question:
      "Compare a call with a fold or reraise against a similar opener, position, opening size, and effective stack.",
  },
  sb: {
    category: "Blind play",
    title: "Compare small-blind responses to steals",
    metric: "sb_call_steal",
    why: "Forced money and postflop position change the decision in the small blind.",
    question:
      "Which hands did you call, fold or raise against the same steal position?",
  },
  bb: {
    category: "Blind play",
    title: "Compare big-blind responses to steals",
    metric: "bb_call_steal",
    why: "The big blind already has money committed. Price and opener position can differ materially between hands.",
    question:
      "Compare calls, folds and raises at similar prices. Keep unopened checks and completions in a separate sample.",
  },
  complete: {
    category: "Blind play",
    title: "Review small-blind limps and completions",
    metric: "open_limp",
    position: "SB",
    why: "These are unopened decisions with chips owed, distinct from calls facing a raise.",
    question:
      "Which hands did you complete, fold or raise before anyone had voluntarily entered?",
  },
  reraise: {
    category: "Reraising",
    title: "Review legal three-bet opportunities",
    metric: "three_bet",
    why: "This cohort starts from hands where a full third bet was legally available.",
    question:
      "Which opener positions, raise sizes and stack depths distinguish the times you reraised from the alternatives?",
  },
  four: {
    category: "Reraising",
    title: "Review four-bet opportunities as the opener",
    metric: "four_bet",
    why: "Four-bet opportunities start from your opens that faced a full three-bet with a legal raise available.",
    question:
      "Compare the original opening size, the opponent's raise and your available stack before the response.",
  },
  facing: {
    category: "Reraising",
    title: "Review responses facing a three-bet",
    metric: "fold_to_three_bet",
    why: "The eligible opportunities include first responses to a full three-bet.",
    question:
      "Compare a fold with a call or raise against comparable prices and positions.",
  },
  flop: {
    category: "Postflop",
    title: "Review flop continuation decisions",
    metric: "cbet_flop",
    why: "Eligible checks and bets came from the final preflop aggressor with a legal chance to open the flop.",
    question:
      "What changes between in-position and out-of-position decisions, or between heads-up and multiway pots?",
  },
  turn: {
    category: "Postflop",
    title: "Review turn continuation decisions",
    metric: "cbet_turn",
    why: "Continuing on the turn is tracked with its own eligibility rules.",
    question:
      "Compare similar pot types and effective stacks. What changed between the flop and turn?",
  },
  later: {
    category: "Postflop",
    title: "Review river continuation decisions",
    metric: "cbet_river",
    why: "These recorded river decisions continue a qualified betting line.",
    question:
      "Which board changes and prior actions distinguish the times you bet from the times you checked?",
  },
  raise: {
    category: "Postflop",
    title: "Review flop check-raise opportunities",
    metric: "check_raise_flop",
    why: "This sample covers first responses where a raise was legally available after checking.",
    question:
      "Compare the initial bettor's position, board, and price across raises and other decisions.",
  },
  response: {
    category: "Postflop",
    title: "Review responses to flop bets",
    metric: "fold_bet_flop",
    why: "These were observed first decisions directly facing a flop bet.",
    question:
      "Compare your position, the pot type, and the price across folds and other responses.",
  },
  river: {
    category: "River decisions",
    title: "Review the largest recorded river calls",
    metric: "call_bet_river",
    why: "Larger calls make the contestable pot, price, and previous betting line worth reconstructing.",
    question:
      "What pot share did the recorded price require, and what information was available at the time?",
  },
  large: {
    category: "Large pots",
    title: "Review hands with large net swings",
    metric: "net",
    why: "Large settled results surface high-impact hands for review regardless of outcome.",
    question:
      "Where did the biggest commitments happen? Compare wins and losses. Use the replay adjustment only when the runout qualifies.",
  },
  showdown: {
    category: "Showdown",
    title: "Review the hands you take to showdown",
    metric: "wtsd",
    why: "The denominator is hands that saw the flop with a known showdown outcome. Positive awards and net profit answer different questions.",
    question:
      "Compare the lines that reached showdown with the lines that ended earlier at similar positions and pot types.",
  },
} as const satisfies Record<
  string,
  {
    category: string;
    title: string;
    metric: StatisticsMetric;
    position?: string;
    why: string;
    question: string;
  }
>;

export type Topic = keyof typeof topics;
export type TopicSpec = (typeof topics)[Topic];
export const isTopic = (key: unknown): key is Topic =>
  typeof key === "string" && Object.hasOwn(topics, key);
export const scopedTopic = (query: Query, key: Topic): ScopeParams => {
  const scope = analyticalScope({ ...query, player: undefined }).params;
  if (key === "complete") scope.position = "SB";
  if (key !== "sb" && key !== "bb") delete scope.stealPosition;
  return scope;
};
export const topicConfig = (query: Query, finding: Topic) => ({
  kind: opportunityVersion,
  finding,
  scope: scopedTopic(query, finding),
});
export function savedTopic(value: unknown) {
  if (
    !value ||
    typeof value !== "object" ||
    !("kind" in value) ||
    value.kind !== opportunityVersion ||
    !("finding" in value) ||
    !isTopic(value.finding) ||
    !("scope" in value) ||
    !value.scope ||
    typeof value.scope !== "object" ||
    Array.isArray(value.scope)
  )
    return null;
  return topicConfig(value.scope as Query, value.finding);
}
export const topicUrl = (
  query: Query,
  finding?: Topic,
  extra: Record<string, string | undefined> = {},
) =>
  analyticalUrl(
    studyPath,
    { ...query, player: undefined },
    { finding, ...extra },
  );
export const studyReplay = (
  query: Query,
  finding: Topic,
  extra: Record<string, string | undefined> = {},
) =>
  replayUrl(
    {
      ...scopedTopic(query, finding),
      scope: "1",
      finding,
      bucket: query.bucket,
      studySort: query.studySort,
      studyReview: query.studyReview,
      studyOpener: query.studyOpener,
      studyPage: query.studyPage,
    },
    { queue: "historical-study", ...extra },
  );

export type Opportunity = {
  key: Topic;
  result: MetricResult;
  count: bigint;
  complete: boolean;
};
export function opportunities(
  results: readonly MetricResult[],
  singleUnit: string | undefined,
) {
  return (Object.keys(topics) as Topic[])
    .flatMap((key): Opportunity[] => {
      const result = results.find(
        (r) =>
          r.metric === topics[key].metric &&
          (key === "large" ? r.unit === singleUnit : r.unit === null),
      );
      if (!result || !result.denominator) return [];
      if (key === "river" && !result.numerator) return [];
      return [
        {
          key,
          result,
          count: key === "river" ? result.numerator : result.denominator,
          complete: !result.incomplete,
        },
      ];
    })
    .sort(
      (a, b) =>
        Number(b.complete) - Number(a.complete) ||
        (a.count > b.count
          ? -1
          : a.count < b.count
            ? 1
            : a.key.localeCompare(b.key)),
    );
}
