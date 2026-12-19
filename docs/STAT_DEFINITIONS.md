# Statistic definitions

Proposed PokerIQ v1 definitions for No-Limit Texas Hold’em. Every statistic returns selected player-hands, evidence-qualified player-hands, opportunities with a unit, numerator, denominator with a unit, exclusions by reason, definition version, and value. Opportunities can be hands, decision events, or tournament entries. Where a ratio uses a denominator other than opportunities, expose both. Zero denominator yields unavailable and zero numerator with a positive denominator yields zero. Aggregate counts before dividing. Define inclusion per metric and use drill-down to inspect the exact eligible observations.

## Preflop and positional

| Metric | Numerator | Denominator and eligibility |
| --- | --- | --- |
| VPIP | Hands with at least one voluntary preflop chip contribution through calling, betting or raising, including short all-ins | Dealt-in hands where an actual voluntary decision is established and the result of the hand-level test is known. Forced blinds, straddles and antes alone never count. A blind that gets a check option has an opportunity. |
| PFR | Hands with any recorded voluntary preflop raise, including a legal short all-in raise above the current wager | Dealt-in hands with at least one observed legal raise opportunity and a known hand-level result. Exclude forced posts and all-in calls. |
| 3-bet | Opportunities taken by moving the preflop wager from level 2 to 3 | One per player-hand with a legal raise option facing level 2. A call, fold or check counts as a miss if it was a legal raise spot. |
| 4-bet | Original opener’s opportunities taken by moving from level 3 to 4 | One per player-hand for the opener facing level 3 with a legal raise option. Publish a separate cold 4-bet for eligible players other than the opener. |

Count the standard big blind as level 1, and number full voluntary increases in order. For this version, incomplete raises do not advance the level for 3-bet/4-bet reporting. A series of short all-ins can affect legal reopening according to the supported ruleset without adding full raises. A bettor can raise only if legal against an opponent able to contest further chips. Reconstruct this from the action prefix and versioned table rules, including the size of the last full raise and amounts faced since the actor last acted. Straddled or unusual forced-action hands without a validated ruleset are excluded from raise-level stats with a reason.

Position derives from button, blind posts and the actual dealt-in seats in a supported ring order. Heads-up button and small blind share a seat and receive a dedicated label. Missing button or inconsistent ordering yields unknown. Analyze IP/OOP relative to the active contenders at the decision. In multiway pots, classify first, middle, or last among active players where defensible.

## Postflop

| Metric | Numerator | Denominator and eligibility |
| --- | --- | --- |
| Aggression factor (AF) | Bets + raises | Calls. Also disclose eligible postflop action count and distinct player-hands. If calls are zero, show the numerator and mark AF unavailable. |
| Aggression frequency (AFq) | Bets + raises | Bets + raises + calls + folds. Publish by street and combined across postflop streets. Checks are outside this convention. |
| C-bet | Player opens betting at their eligible street decision | Flop opportunity belongs to the final voluntary preflop aggressor with the option to open betting before any opponent bet. Turn and river opportunities belong to the previous street’s closing aggressor in a continuing c-bet line. A check at the first such decision is a miss. With a prior lead or no legal bet (including already all-in), no opportunity. |
| Delayed turn c-bet | Preflop aggressor opens turn betting | Preflop aggressor previously declined a legal flop c-bet and the flop checked through, with a legal turn opening decision before any opponent bet. |
| Fold to c-bet | Folds to the directly faced c-bet | First decisions actually facing the c-bet before an intervening raise, including call/raise opportunities and short-stack calls. |
| Went to showdown (WTSD) | Hands reaching showdown while still contesting a pot | Hands where the player saw a flop and showdown participation is known. All-in runouts count with confirmed participation even if cards stay private. |
| Won at showdown (W$SD) | Showdowns with a positive observed pot award | Confirmed player showdowns with known awards. Split-pot recipients count as winners, including when payout is below total contribution. |
| Won when saw flop (WWSF) | Hands with a positive observed pot award after seeing the flop | Hands where the player saw the flop and award outcome is known, including hands won before showdown. |

A misleading or incomplete street contributes only when evidence establishes both eligibility and outcome. A later recorded action cannot repair an unknown prefix for an action-order metric. Starting-hand heatmaps group only observed hole cards into pairs, suited, and offsuit classes and show known-card coverage.

## Results, equity and tournaments

- **Net hand result** equals awards plus returned wagers minus gross posted and voluntarily wagered units. Rake withheld from awards is already reflected in net result. Exclude unmodeled cashouts and unreconciled hands from net totals and report coverage. Cash BB/100 equals 100 times the sum of each eligible result divided by that hand’s big blind, divided by eligible hands. Report cash totals by currency and tournament results in chips separately.
- **All-in equity adjustment** replaces observed awards from eligible contested pots with expected awards. For each eligible pot, expected award equals exact expected share times the distributable pot at the resolved stake, using only board cards known before the remaining runout and all eligible players’ known hole cards. Adjusted net equals actual net plus expected minus observed award on covered pots, retaining original contribution and returns. V1 covers complete, reconciled single-board hands with one contested pot and a supported locking point at which no further betting can alter it. On the reconciled comparison sample, uncovered all-ins retain their actual net and are identified in coverage. This measures the card-runout adjustment on the covered sample.
- **Equity** equals expected pot share. On each equally likely board completion, award 1 to a sole winner and split 1 equally for ties. Known dead cards are removed. Weighted ranges condition on collision-free joint combinations. Exact hand counts or reproducible simulation, model assumptions, and sample count accompany the result.
- **Pot odds** break-even equity equals legal call amount divided by eligible pot before the call plus that call, under the explicit assumption of no further betting and known rake treatment. Exclude amounts the caller cannot win. Zero call gives a free decision when a positive pot is eligible. A zero denominator is unavailable.
- **ICM** awards the next finishing place with probability proportional to each remaining positive stack, then recurses over the remaining seats and payouts. Active seats require positive stacks in the initial calculator. Validate nonnegative, descending payouts and reject missing or excessive inputs. Report prize equity separately from chip equity with an exact work limit.
- **Tournament ROI** equals 100 times net profit divided by net entry cost, calculated per currency from settled events with fully tracked entries. Net entry cost includes buy-ins and fees less refunds. Profit includes payouts and cash bounties less net cost. Fully refunded and incomplete events are excluded with counts. **ITM** equals events with a known paid finish divided by completed events with known finish and prize eligibility, counted once per hero per event regardless of reentries. Bounties alone do not count as a paid finish.
- **Leak indicators** use denominators by cohort and a versioned comparison source. Use Wilson intervals for bounded binomial rates when observations support the assumption. For clustered samples, use a suitable session-level resampling method with a fixed seed or defer the flag. Flag only when the interval and effect-size threshold support a material deviation. Disclose multiple comparisons and label results exploratory when no correction was applied.

## Synthetic acceptance vectors

- Big blind checks after a limp, then folds on the flop. VPIP is 0/1 for that player. A short blind already all-in and never given a decision has zero opportunities.
- Opener raises from 2 to 6, next player raises to 18, and the opener calls. The second player records 3-bet 1/1, and the opener records 4-bet 0/1 if eligible to raise.
- In a 100-unit pot, two tied winners each receive 50. With a defined showdown outcome, each counts as a W$SD success. PokerIQ reports the net ledger result independently.
- One postflop bet, one raise, two calls, two folds, and a check give AF 2/2 and AFq 2/6. Attach the total number of player-hands those events spanned.
- Heads-up all-in with each player contributing 50 units, zero rake and a player assigned 60% equity. A 100-unit observed award gives actual net 50 and adjusted net 10.

## M4.1 core evidence v1

- **Fold to 3-bet** uses the player's first observed voluntary decision while facing the exact wager established by the third full preflop betting level. A fold counts as a success and a call, raise, or all-in counts as a miss. A check with nothing owed is outside the denominator. A subsequent full raise or short increase supersedes the faced price, even when a short increase leaves the full-bet level unchanged. Report the original full opener and other actors separately as well as together. A legal re-raise is unnecessary for a fold/call opportunity.
- **One opportunity per player-hand** means an eligible player contributes at most once to each preflop metric. If a short all-in is followed by legally reopened betting at the same full level, a later eligible full re-raise can realize that hand's opportunity. Cold 4-bet follows the documented non-opener cohort. The original opener is the actor responsible for the first full voluntary increase.
- **Imported analysis sample** excludes every incomplete or partially parsed imported hand before selecting metric evidence. Rejected records have no active hand. Import recovery and Hand History retain those records for inspection. A complete hand with an unknown UTC timestamp remains eligible for analysis.
- **Players calculation coverage** counts observed hands in the selected sample even if a core or advanced calculation is incomplete. Each displayed rate uses its own eligible decisions from completed calculations.
- **Partial evidence** can establish a positive VPIP through explicit voluntary chip movement by a confirmed dealt-in player. An unresolved open betting round cannot establish a hand-level miss. Imported prefixes may support action-level metrics until the first observed gap. Detailed partial reconstructions do not establish action-order eligibility by themselves. A trustworthy preflop close may still be available when subsequent streets or settlement are missing.
- **Selective sampling** is determined from the initial live observation and survives edits. The representative view excludes both selective live categories and manually reconstructed samples whose selection procedure is unknown. The descriptive view includes supported observations and labels the sample. Active live-session hands are held out of the study query.
- **Financial units** are cash currency and minor-unit scale, or the individual tournament chip unit. Ledger net and user-reported partial net are separate evidence. BB/100 sums exact per-stake ratios and divides once by eligible cash hands. Session net and hourly use finalized session entries and playing time separately from hand evidence.

### Verification and benchmark

Run the local Stats page after importing a synthetic history, then select **Calculate next batch**. Backfill runs at most eight candidates per request with a request deadline. Previously committed revisions remain available after interruption. The page separates unavailable values from provisional results that still have pending or failed evidence. Manually reconstructed samples enter the descriptive view because their selection procedure is unknown.

The local Apple Silicon run extracted 10,000 hands in 1.591 s and 100,000 in 14.938 s after warm-up. Extraction used six pre-parsed original fixture families. PostgreSQL persisted 270,000 rows across 10,000 revisions in 10.933 s using the evidence RPC in one local transaction. The query over 10,001 player-hands, including one pending revision, took 864 ms. A currency/date filter over 1,092 hands took 116 ms, and one incremental persistence call took 3.3 ms. These timings exclude remote HTTP latency. The database benchmark rolls back all data, and the 100,000-hand measurement covers extraction only.

## M4.2 advanced evidence v1

Each preflop rate counts at most one opportunity per identified player-hand. Postflop rates count the first qualifying decision per player per street unless specified otherwise. Missing betting prefixes, unsupported forced-action rules, and unidentifiable actors are exclusions. A later observation cannot repair an earlier gap. A documented short raise is a raise response, but only full increases advance betting levels.

| Metric | Numerator and eligible denominator |
| --- | --- |
| RFI | Increase the price on the first legal raise decision before any voluntary money enters. |
| Open limp | Call the full price at the first unopened voluntary decision with chips owed. Folds and raises in that spot count as misses. |
| Limp-call, limp-fold, limp-raise | The named response to the first increase faced after a voluntary full-price call before any increase, including overlimps. A short all-in call is a call. |
| Cold call | Call on the first decision facing a still-current full raise, with no prior voluntary contribution. Forced bets do not disqualify the actor. |
| Squeeze | Make a full re-raise on the first legal decision facing the initial full open after at least one other player called it. Any intervening price increase ends this window. |
| Fold to 4-bet | Fold on the first decision directly facing the price of the fourth full betting level. |
| Attempt to steal | Increase the price on the first unopened legal raise decision from CO, BTN, SB, or heads-up BTN/SB. |
| Successful steal | All opponents fold preflop to that uncontested steal price. Only attempts with observed outcomes enter the denominator. Any call or subsequent wager increase is a failure. |
| SB/BB fold, call or re-raise versus steal | The named response on each blind's first decision directly facing the original steal price. Fold and call need no legal raise option. The re-raise rate requires that option. |
| Flop, turn and river continuation bets | See the existing continuing-line definition above. An eligible check is a miss. A delayed turn c-bet can start a continuing river line. |
| Delayed turn continuation bet | The final preflop aggressor checked an eligible unopened flop decision and the flop checked through. The turn denominator requires that player's legal unopened decision. |
| Fold, call or raise versus a c-bet | The named response at the first directly faced c-bet decision per street. Any intervening increase ends that price's cohort. Combined responses sum these street decisions. |
| Donk by street | Bet before the previous street's closing aggressor has acted, while that aggressor can act and the pot is unopened. The denominator also includes qualifying checks. |
| Check-raise by street | Raise on the first eligible response to a bet after checking that street. The denominator requires legal raise rights. |
| Fold to check-raise | Fold on the first decision directly facing a check-raise. Count at most one such response per player per street. |
| Fold, call or raise facing a bet | The named response at the first observed decision facing a positive wager per street. The raise denominator requires legal raise rights. |
| Turn and river probe | Bet before the prior initiative holder acts after a street they had a legal chance to open checked through. The denominator also includes qualifying checks. |
| Double and triple barrel | Open the turn or river on a legal unopened decision after opening the previous consecutive street or streets and remaining the closing aggressor of each. The original preflop role is irrelevant. |
| WTSD, W$SD and WWSF | Use the existing definitions above. A known positive observed payout can qualify a win independently of net profit. A payout miss needs reconciled settlement. |
| Street, showdown, and award counts | One per player-hand when seeing a street, contesting showdown, or winning with or without showdown is established. An observed muck does not require private cards. |

Pot types use the count of full preflop increases after a defensible preflop close. Zero full increases is limped or unraised only when no short increase changes the classification. The flop cohort counts remaining contenders at the first flop deal, including all-ins. Actual dealt-in count and maximum table capacity are separate dimensions. At a decision, order non-folded, non-all-in actors clockwise from the button. Two actors are IP or OOP. Three or more are first, middle, or last. Keep missing context unknown.

Effective depth is the smaller of a player's starting stack and the largest opponent starting stack. Require the full dealt-in roster and its starting stacks. Divide by the actual big blind using exact comparisons against 20, 40, 80 and 120. Starting-hand class requires both distinct hole cards with known ranks and suits. Store one context per identified player-hand and compact decision groups by street and relative position. The original sampling cohort survives edits, and active live sessions stay outside the study sample.

### M4.2 benchmark

Run extraction with `POKERIQ_STATS_ADVANCED_BENCHMARK=1 npm test -- src/domain/poker/statistics/performance.test.ts`. The local SQL harness accepts `-v advanced=1` when invoked through the Supabase Docker container's psql. It rolls back all benchmark rows.

| 10,000-hand workload | Documented M4.1 baseline | M4.2 advanced version |
| --- | ---: | ---: |
| Extract six synthetic hand families | 1.591 s | 1.987 s, 2,565,057 rows across all seats |
| Persist 10,000 revisions, one player per revision | 10.933 s, 270,000 rows | 30.420 s, 570,000 rows |
| Aggregate the selected player-hands | 864 ms | 2,389 ms |
| Aggregate by preflop and action position | — | 2,093 ms |
| Filter by currency and date | 116 ms | 231 ms |
| Add starting class, pot type, street, and relative-position filters | — | 305 ms |
| Persist one incremental revision | 3.3 ms | 9.0 ms |

Extraction measures pre-parsed hand families across all identified seats. SQL uses one synthetic player per revision and measures PostgreSQL execution after collecting planner statistics. Persistence timing excludes the `ANALYZE` step. Timings exclude remote request latency and do not measure an all-player 10,000-hand database query.


## Financial reporting

M6 uses the existing `core-nlhe-1` net, BB/100, reported net and playing-frequency evidence, and the `advanced-nlhe-1` showdown observation. The [financial reporting guide](FINANCIAL_REPORTS.md) defines session accounting, sample selection, cumulative series and drawdown. M6 introduces no new hand evidence version.


## Showdown equity calculator

PokerIQ M8.1's `nlhe-equity-1` calculates expected fractional pot share alongside separate win, tie, and loss probabilities. The [equity guide](EQUITY.md) defines legal weighted assignments, exact workloads, sampling and uncertainty.


## Historical mathematical study

M8.2 uses `all-in-nlhe-1` for signed, revision-scoped runout adjustment evidence. See the [historical math guide](HISTORICAL_MATH.md) for the before-action timing, capped eligible pots, SPR, incremental EV, precision and exclusion rules.


## Custom historical reports

M9.1 aggregates existing evidence under the same eligibility and denominator definitions. See the [Advanced Analysis guide](ADVANCED_ANALYSIS.md) for conditional samples, accountable units, coverage and versioned report definitions.


## Study diagnostics

M9.2 reuses core and advanced opportunity definitions in `session-comparison-1`. See the [Study Diagnostics guide](STUDY_DIAGNOSTICS.md) for minimum support, session clustering, multiplicity, selective samples and financial coverage.
