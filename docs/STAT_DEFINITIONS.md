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
- **All-in equity adjustment** replaces observed awards from eligible contested pots with expected awards. For each eligible pot, expected award equals exact expected share times the distributable pot at the resolved stake, using only board cards known before the remaining runout and all eligible players’ known hole cards. Adjusted net equals actual net plus expected minus observed award on covered pots, retaining original contribution and returns. V1 covers complete, reconciled single-board hands with one contested pot and a supported locking point at which no further betting can alter it. Uncovered all-ins are disclosed and excluded from the comparable adjusted series. This measures the card-runout adjustment on the covered sample.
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
