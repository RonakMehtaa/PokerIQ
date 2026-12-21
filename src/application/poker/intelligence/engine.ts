import { money } from "@/application/poker/finance/report";
import { positionNames } from "@/application/poker/statistics/study";
import {
  totalVariation,
  type Diagnostic,
} from "@/domain/poker/diagnostics/engine";
import {
  assessmentVersion,
  evidenceLabel,
  type Aggregate,
  type Assessment,
  type Finance,
  type Finding,
  type Rate,
  type Scope,
  type Support,
} from "./model";

const split = (row: Rate | undefined) =>
  row?.n != null && row.d != null && Number(row.d) > 0
    ? Number(row.n) / Number(row.d)
    : null;
const percent = (value: number) => (100 * value).toFixed(1) + "%";
const points = (value: number) =>
  (100 * Math.abs(value)).toFixed(1) + " percentage points";
const observed = (row: Rate) => `${row.n} of ${row.d}`;
const known = (row: Rate): row is Rate & { n: string; d: string } =>
  row.n !== null && row.d !== null && Number(row.d) > 0;
const yielded = (rate: Rate | undefined): rate is Rate =>
  Boolean(rate && Number(rate.n) > 0);
const position = (context: string) =>
  positionNames[context] ?? evidenceLabel(context);
const names: Record<string, string> = {
  vpip: "VPIP",
  pfr: "PFR",
  rfi: "raise first in",
  cold_call: "cold calls",
  open_limp: "open limps",
  three_bet: "three-bet",
  fold_to_three_bet: "fold to a three-bet",
  wtsd: "WTSD",
  wsd: "W$SD",
  wwsf: "WWSF",
  afq: "postflop aggression frequency",
  cbet_flop: "flop continuation bet",
};
const financialName: Record<Finance["dimension"], string> = {
  overall: "Overall",
  position: "By position",
  pot: "By pot type",
  preflop_action: "By primary preflop action",
  showdown: "By showdown status",
};

function references(values: (string | null | undefined)[]): Support[] {
  const unique = new Map<string, Support>();
  for (const value of values) {
    if (!value) continue;
    const [hand, revision, event] = value.split("/");
    if (!hand || !revision) continue;
    unique.set(
      value,
      event ? { hand, revision, sequence: Number(event) } : { hand, revision },
    );
  }
  return [...unique.values()].slice(0, 6);
}

export function composition(aggregate: Aggregate) {
  const dimensions = [...new Set(aggregate.mix.map((row) => row.dimension))];
  return dimensions.flatMap((dimension) => {
    const counts = (side: "a" | "b") =>
      Object.fromEntries(
        aggregate.mix
          .filter((row) => row.dimension === dimension && row.side === side)
          .map((row) => [row.context ?? "Unknown", row.hands]),
      );
    const distance = totalVariation(counts("a"), counts("b"));
    return distance !== null && distance >= 0.25 ? [dimension] : [];
  });
}

/** Hold the position distribution fixed at the baseline's eligible opportunity weights. */
function fixedMix(aggregate: Aggregate, a: Rate, b: Rate) {
  const all = aggregate.rates.filter(
    (row) =>
      row.dimension === "position" && row.metric === a.metric && known(row),
  );
  const current = new Map(
    all.filter((row) => row.side === "a").map((row) => [row.context, row]),
  );
  const previous = all.filter((row) => row.side === "b");
  if (
    previous.length < 2 ||
    previous.some((row) => !current.has(row.context)) ||
    previous.reduce((sum, row) => sum + Number(row.d), 0) !== Number(b.d) ||
    [...current.values()].reduce((sum, row) => sum + Number(row.d), 0) !==
      Number(a.d)
  )
    return null;
  return (
    previous.reduce(
      (sum, row) => sum + Number(row.d) * split(current.get(row.context))!,
      0,
    ) /
      Number(b.d) -
    split(b)!
  );
}

type Draft = Pick<Finding, "category" | "title" | "summary" | "claim"> &
  Partial<
    Pick<
      Finding,
      "context" | "results" | "limitations" | "study" | "positive" | "report"
    >
  >;

export function assess(
  aggregate: Aggregate,
  scope: Scope,
  inference: Diagnostic[] = [],
): Assessment {
  const readiness = aggregate.samples.a;
  const findings: Finding[] = [];
  const finance = aggregate.financial.filter(
    (row) => row.side === "a" && row.dimension === "overall",
  );
  if (!readiness?.selected)
    return {
      status: "empty",
      executive:
        "Import completed hands or broaden the scope to see a game assessment.",
      priorities: [],
      findings,
      finance,
    };

  const overall = (metric: Rate["metric"], side: Rate["side"] = "a") =>
    aggregate.rates.find(
      (row) =>
        row.metric === metric &&
        row.dimension === "overall" &&
        row.side === side,
    );
  const positions = aggregate.rates.filter(
    (row) => row.side === "a" && row.dimension === "position",
  );
  function add(rule: string, data: Draft, rows: (Rate | undefined)[] = []) {
    const evidence = rows.filter(
      (row): row is Rate & { n: string; d: string } =>
        row !== undefined && known(row),
    );
    const primary = evidence[0];
    const opportunities = Number(primary?.d ?? 0);
    const sessions = primary?.recurring ?? 0;
    const representative = scope.current.population === "representative";
    const recurring = representative && opportunities >= 30 && sessions >= 2;
    const claim =
      data.claim === "recurring" && !recurring ? "descriptive" : data.claim;
    findings.push({
      ...data,
      id: assessmentVersion + "/" + rule,
      rule,
      version: assessmentVersion,
      scope,
      coverage: readiness!,
      claim,
      context: data.context ?? {},
      results: data.results ?? [],
      study:
        recurring || claim === "supported_difference" ? data.study : undefined,
      confidence:
        claim === "supported_difference"
          ? "Session-clustered, multiplicity-adjusted historical comparison"
          : claim === "financial"
            ? "Reconciled hand ledger"
            : claim === "recurring"
              ? "Recorded in multiple sessions"
              : opportunities < 30
                ? "Preliminary · fewer than 30 eligible opportunities"
                : "Descriptive observed evidence",
      limitations: [
        ...(data.limitations ?? []),
        ...(evidence.length && !representative
          ? ["This scope includes selectively recorded observations."]
          : []),
      ],
      priority: {
        opportunities,
        sessions,
        reason:
          claim === "supported_difference"
            ? "Material change with diagnostic support"
            : recurring
              ? "Repeated in several sessions with at least 30 eligible opportunities"
              : "Context for reviewing recorded play",
      },
      evidence: evidence.map((row) => ({
        metric: row.metric,
        selected: row.selected,
        numerator: row.n,
        denominator: row.d,
        eligible: row.d,
        side: row.side,
        context: row.context,
      })),
      support: references([
        ...evidence.flatMap((row) => [row.success, row.other]),
        ...(data.results ?? []).flatMap((row) => [row.loss_hand, row.win_hand]),
      ]),
    });
  }

  const vpip = overall("vpip"),
    pfr = overall("pfr"),
    cold = overall("cold_call"),
    limp = overall("open_limp");
  const opening = overall("rfi");
  const leadingCall = positions
    .filter((row) => row.metric === "cold_call" && yielded(row))
    .sort(
      (a, b) =>
        Number(b.n) - Number(a.n) ||
        (a.context ?? "").localeCompare(b.context ?? ""),
    )[0];
  if (
    vpip &&
    pfr &&
    known(vpip) &&
    known(pfr) &&
    Number(vpip.n) > 0 &&
    (yielded(cold) || yielded(limp) || yielded(opening))
  ) {
    const comparableGap =
      vpip.d === pfr.d &&
      vpip.selected === pfr.selected &&
      Number(vpip.n) > Number(pfr.n);
    const first = leadingCall ?? cold ?? limp ?? opening;
    const calls = leadingCall?.context
      ? ` ${position(leadingCall.context)} accounts for the most documented cold calls (${observed(leadingCall)} eligible there).`
      : "";
    const action =
      yielded(cold) && known(cold)
        ? ` Cold calls occurred on ${observed(cold)} eligible spots.`
        : yielded(limp) && known(limp)
          ? ` Open limps occurred on ${observed(limp)} eligible spots.`
          : opening && known(opening)
            ? ` First-in raises occurred on ${observed(opening)} eligible spots.`
            : "";
    add(
      "participation-and-calling",
      {
        category: "participation",
        title: comparableGap
          ? "Participation exceeded raising"
          : "How you entered pots",
        summary: `VPIP was ${percent(split(vpip)!)} and PFR was ${percent(split(pfr)!)}.${action}${calls}`,
        claim: "recurring",
        context: leadingCall?.context ? { position: leadingCall.context } : {},
        results: aggregate.financial
          .filter(
            (row) =>
              row.side === "a" &&
              row.dimension === "preflop_action" &&
              row.context ===
                (yielded(cold)
                  ? "cold_call"
                  : yielded(limp)
                    ? "open_limp"
                    : "open_raise"),
          )
          .slice(0, 2),
        limitations: [
          "These metrics can qualify on different hands. The gap does not count calls or establish their quality.",
        ],
        study: leadingCall?.context
          ? `Compare cold calls and passes from ${position(leadingCall.context)} against similar opens.`
          : "Review first-in decisions separately from responses to an earlier raise.",
        report: first
          ? {
              metric: first.metric,
              ...(leadingCall?.context
                ? { dimension: "position", value: leadingCall.context }
                : {}),
            }
          : undefined,
      },
      [first, vpip, pfr, cold, opening, limp, leadingCall].filter(
        (row, i, all) => all.indexOf(row) === i,
      ),
    );
  }

  const positionRates = positions
    .filter((row) => row.metric === "pfr" && yielded(row) && known(row))
    .sort(
      (a, b) =>
        Number(b.d) - Number(a.d) ||
        (a.context ?? "").localeCompare(b.context ?? ""),
    );
  const p = positionRates[0];
  if (p?.context) {
    const pVpip = positions.find(
      (row) => row.metric === "vpip" && row.context === p.context,
    );
    const pMoney = aggregate.financial.filter(
      (row) =>
        row.side === "a" &&
        row.dimension === "position" &&
        row.context === p.context,
    );
    const portion =
      p.context === "SB" || p.context === "BB" || p.context === "BTN_SB";
    const pRaise = split(p);
    if (
      pVpip &&
      known(pVpip) &&
      pMoney.length &&
      pRaise !== null &&
      p.context !== leadingCall?.context
    )
      add(
        "position-role",
        {
          category: "position",
          title: `Participation and results from ${position(p.context)}`,
          summary: `From ${position(p.context)}, you entered ${observed(pVpip)} eligible hands and raised on ${observed(p)} raising opportunities. The ledger shows ${pMoney
            .slice(0, 2)
            .map((row) => money(row.net, row.unit))
            .join(" and ")} for that seat.`,
          claim: "descriptive",
          results: pMoney.slice(0, 2),
          context: { position: p.context },
          limitations: [
            portion
              ? "Seat results include forced blind contributions."
              : "Whole-hand net reflects all streets and the selection of pots played.",
          ],
          report: { metric: "pfr", dimension: "position", value: p.context },
        },
        [p, pVpip],
      );
  }

  const three = overall("three_bet"),
    foldThree = overall("fold_to_three_bet");
  const blind = (["bb", "sb"] as const)
    .map((bl) => {
      const trio = (["fold", "call", "raise"] as const).map((act) =>
        overall(`${bl}_${act}_steal`),
      );
      const [fold, call, raise] = trio;
      return {
        bl,
        fold,
        call,
        raise,
        d:
          fold &&
          call &&
          raise &&
          known(fold) &&
          known(call) &&
          known(raise) &&
          fold.d === call.d &&
          call.d === raise.d &&
          Number(fold.n) + Number(call.n) + Number(raise.n) === Number(fold.d)
            ? Number(fold.d)
            : 0,
      };
    })
    .sort((a, b) => b.d - a.d)[0];
  if (blind.d || (three && known(three) && Number(three.n) > 0)) {
    const blindName = blind.bl === "bb" ? "big blind" : "small blind";
    const recurringRate = blind.d ? blind.call : three;
    const contextual = aggregate.rates
      .filter(
        (row) =>
          row.side === "a" &&
          row.dimension === "opener" &&
          row.metric === recurringRate?.metric &&
          known(row),
      )
      .sort(
        (a, b) =>
          Number(b.d) - Number(a.d) ||
          (a.context ?? "").localeCompare(b.context ?? ""),
      )[0];
    const [seat, opener, size, depth] = contextual?.context?.split("|") ?? [];
    const contextLine =
      contextual && opener
        ? ` The largest verified opener and price group faced ${position(opener)} in one observed price and stack group (${contextual.d} eligible).`
        : "";
    const blindLine = blind.d
      ? `In the ${blindName}, you folded ${blind.fold?.n}, called ${blind.call?.n}, and raised ${blind.raise?.n} times across ${blind.d} qualified steal responses.`
      : "";
    const threeLine =
      three && known(three)
        ? `Three-bets occurred on ${observed(three)} legal opportunities.`
        : "";
    add(
      "responses-to-raises",
      {
        category: "defense",
        title: "Responses to earlier raises",
        summary: [blindLine, threeLine].filter(Boolean).join(" ") + contextLine,
        claim: "recurring",
        context: opener
          ? {
              seat,
              opener,
              size: size === "?" ? "Unknown" : evidenceLabel(size),
              depth: depth === "?" ? "Unknown" : evidenceLabel(depth),
            }
          : {},
        limitations: [
          contextual
            ? "Opener, price and stack detail cover a subset of recorded opportunities."
            : "Verified opener and price coverage is unavailable for this summary.",
        ],
        study: blind.d
          ? "Review defense against the same opener and price. Compare calls with folds and raises."
          : "Review three-bets by opener position and effective stack.",
        report: {
          metric: recurringRate!.metric,
          ...(!blind.d
            ? {}
            : { dimension: "position", value: blind.bl.toUpperCase() }),
        },
      },
      [
        recurringRate,
        blind.fold,
        blind.raise,
        three,
        foldThree,
        contextual,
      ].filter((row, i, all) => all.indexOf(row) === i),
    );
  }

  const wtsd = overall("wtsd"),
    wsd = overall("wsd"),
    wwsf = overall("wwsf");
  if (
    wtsd &&
    wsd &&
    wwsf &&
    known(wtsd) &&
    known(wsd) &&
    known(wwsf) &&
    Number(wtsd.n) > 0
  ) {
    const lot = aggregate.rates
      .filter(
        (row) =>
          row.side === "a" &&
          row.dimension === "pot" &&
          row.metric === "wtsd" &&
          yielded(row),
      )
      .sort(
        (a, b) =>
          Number(b.n) - Number(a.n) ||
          (a.context ?? "").localeCompare(b.context ?? ""),
      )[0];
    const aggression =
      lot &&
      aggregate.rates.find(
        (row) =>
          row.side === "a" &&
          row.dimension === "pot" &&
          row.context === lot.context &&
          row.metric === "afq",
      );
    add(
      "showdown-path",
      {
        category: "showdown",
        title: "Reaching showdown and winning there",
        summary:
          `You reached showdown on ${observed(wtsd)} qualified hands and won ${observed(wsd)} documented showdowns. Across flops with known outcomes, you won ${observed(wwsf)}.` +
          (lot?.context
            ? ` ${evidenceLabel(lot.context)} pots supplied ${lot.n} of the showdowns.`
            : "") +
          (aggression && known(aggression)
            ? ` That pot class recorded aggressive actions on ${observed(aggression)} eligible decisions.`
            : ""),
        claim: "descriptive",
        limitations: [
          "A showdown win means an observed award. It does not establish net profit or whether an earlier call was correct.",
        ],
        report: {
          metric: "wtsd",
          ...(lot?.context ? { dimension: "pot", value: lot.context } : {}),
        },
      },
      [wtsd, wsd, wwsf, lot, aggression, overall("cbet_flop")],
    );
  }

  for (const total of finance.slice(0, 3)) {
    const candidates = aggregate.financial.filter(
      (row) =>
        row.side === "a" &&
        row.unit === total.unit &&
        row.dimension !== "overall" &&
        row.context &&
        row.context !== "pending" &&
        BigInt(row.net) !== 0n,
    );
    const axes = (
      ["position", "pot", "preflop_action", "showdown"] as const
    ).flatMap((axis) => {
      const options = candidates
        .filter((row) => row.dimension === axis)
        .sort((a, b) => {
          const value = (r: Finance) =>
            BigInt(r.net) < 0n ? -BigInt(r.net) : BigInt(r.net);
          return value(a) === value(b)
            ? (a.context ?? "").localeCompare(b.context ?? "")
            : value(a) > value(b)
              ? -1
              : 1;
        });
      return options.slice(0, 1);
    });
    const main = axes[0];
    const concentration =
      total.largest_loss && total.gross_losses
        ? Number(total.largest_loss) / Number(total.gross_losses)
        : 0;
    add("financial-contribution/" + total.unit, {
      category: "results",
      title: `${money(total.net, total.unit)} across ${total.covered.toLocaleString("en-US")} reconciled hands`,
      summary:
        (main?.context
          ? `${financialName[main.dimension]}, ${evidenceLabel(main.context)} contributed ${money(main.net, main.unit)}. `
          : "") +
        (concentration >= 0.25
          ? `The largest losing hand accounted for ${percent(concentration)} of gross losses. `
          : "") +
        (main ? "" : "This total uses the observed hand ledger."),
      claim: "financial",
      results: [total, ...axes],
      positive: BigInt(total.net) > 0n,
      limitations: [
        "The breakdowns are alternate views of the same hands. Adding them would double count results.",
        "Observed profit and loss do not grade decisions.",
      ],
      report: {
        metric: "net",
        unit: total.unit,
        ...(main?.context
          ? {
              dimension:
                main.dimension === "overall" ? undefined : main.dimension,
              value: main.context,
            }
          : {}),
      },
    });
  }

  let comparison: string | undefined;
  if (scope.baseline) {
    if (!aggregate.samples.b?.selected)
      comparison = "No qualifying hands in the baseline.";
    else if (aggregate.overlap)
      comparison = `The samples share ${aggregate.overlap} hands. The assessment withholds differences.`;
    else {
      const mix = composition(aggregate);
      const candidates = (
        [
          "vpip",
          "pfr",
          "rfi",
          "cold_call",
          "three_bet",
          "wtsd",
          "wwsf",
        ] as const
      )
        .flatMap((metric) => {
          const a = overall(metric),
            b = overall(metric, "b");
          return a && b && known(a) && known(b)
            ? [{ a, b, delta: split(a)! - split(b)! }]
            : [];
        })
        .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
      if (mix.length)
        comparison = `The samples differ in ${mix.join(", ")}. Pooled shifts may reflect that mix.`;
      const change = candidates.find(({ delta }) => Math.abs(delta) >= 0.05);
      if (change) {
        const { a, b, delta } = change;
        const weighted = fixedMix(aggregate, a, b);
        const fades =
          weighted !== null &&
          (Math.abs(weighted) < 0.05 ||
            Math.sign(weighted) !== Math.sign(delta));
        const other = candidates.find(
          (row) => row.a.metric === (a.metric === "vpip" ? "pfr" : "vpip"),
        );
        const exact = inference.find(
          (row) =>
            row.id === a.metric &&
            row.a.n === Number(a.n) &&
            row.a.d === Number(a.d) &&
            row.b?.n === Number(b.n) &&
            row.b?.d === Number(b.d),
        );
        const supported =
          !mix.length &&
          !fades &&
          exact?.state === "sufficient" &&
          exact.adjusted !== null &&
          exact.adjusted <= 0.05 &&
          exact.limits.length === 0 &&
          exact.test &&
          (exact.test.difference[0] > 0 || exact.test.difference[1] < 0);
        add(
          "historical-change",
          {
            category: "change",
            title: fades
              ? "The pooled shift fades at a fixed position mix"
              : `${names[a.metric]} ${delta < 0 ? "was lower" : "was higher"} in this sample`,
            summary:
              `The recorded rate was ${percent(split(a)!)} versus ${percent(split(b)!)} in the baseline, a ${points(delta)} difference.` +
              (other && Math.abs(other.delta) < 0.05
                ? ` ${names[other.a.metric]} moved by less than five points.`
                : "") +
              (fades
                ? ` At the baseline’s position weights, the gap is ${points(weighted!)}${Math.sign(weighted!) !== Math.sign(delta) && weighted !== 0 ? " in the opposite direction" : ""}.`
                : ""),
            claim: supported ? "supported_difference" : "descriptive",
            context: mix.length
              ? { "Changed composition": mix.join(", ") }
              : {},
            limitations: [
              ...(supported && exact?.test
                ? [
                    `95% clustered interval ${(100 * exact.test.difference[0]).toFixed(1)} to ${(100 * exact.test.difference[1]).toFixed(1)} percentage points.`,
                  ]
                : ["The comparison describes the observed samples."]),
              ...(exact?.limits ?? []),
            ],
            study: supported
              ? "Compare examples of the same decision under matching table and stack conditions."
              : undefined,
            report: { metric: a.metric },
          },
          [a, b, other?.a, other?.b],
        );
      } else if (!comparison)
        comparison = candidates.length
          ? "No measured rate moved by at least five percentage points."
          : "The baseline and current scope have too few comparable opportunities.";
    }
  }

  const priorities = findings
    .filter((row) => row.study)
    .sort(
      (a, b) =>
        Number(b.claim === "supported_difference") -
          Number(a.claim === "supported_difference") ||
        b.priority.sessions - a.priority.sessions ||
        b.priority.opportunities - a.priority.opportunities ||
        a.id.localeCompare(b.id),
    )
    .slice(0, 3);
  const useful =
    priorities[0] ?? findings.find((row) => row.category !== "results");
  const result = finance.length === 1 ? finance[0] : undefined;
  const ledger = result
    ? `The hand ledger records ${money(result.net, result.unit)} across ${result.covered.toLocaleString("en-US")} reconciled hands.`
    : finance.length
      ? "The hand ledger keeps results in separate financial units."
      : "";
  const lead: Record<Finding["category"], string> = {
    participation: "Preflop entries are the clearest place to start",
    position:
      "Participation and outcomes by seat are the clearest place to start",
    defense: "Responses to earlier raises are the clearest place to start",
    showdown:
      "The split between reaching showdown and winning there stands out",
    change: "The baseline gives context for the largest measured shift",
    results: "The recorded results identify the hands to review",
  };
  const executive = useful
    ? `${lead[useful.category]}${useful.context.position ? " from " + position(useful.context.position) : ""}. ${ledger || "Open the recorded opportunities to review examples."}`
    : finance.length
      ? `${ledger} Decision evidence is too limited to identify a recurring tendency.`
      : readiness.pending
        ? "Calculations are still pending. Findings appear as eligible evidence is calculated."
        : "This scope has recorded hands, with too little qualified evidence to summarize decisions or results.";
  return {
    status: findings.length
      ? "ready"
      : readiness.pending
        ? "pending"
        : "insufficient",
    executive,
    priorities,
    findings,
    readiness,
    comparison,
    finance,
  };
}
