# Requirements

All features apply to completed No-Limit Texas Hold’em cash or tournament play. Priorities and dependencies are in the [roadmap](DEVELOPMENT_ROADMAP.md). The approved source list and restrictions live in [platform compliance](PLATFORM_COMPLIANCE.md).

| ID | Capability | Acceptance criteria |
| --- | --- | --- |
| R01 | Hand history import | A user can manually upload a versioned synthetic PokerIQ interchange file or their own completed PokerCraft NLHE hand-history export under the documented planning assumption. Both cash and tournament hands use the same canonical validation path. The importer records which format and version it detected. A registered parser returns records and typed issues with source locations. Mixed batches preserve valid records and report duplicates, conflicts, unsupported formats, malformed hands, and reviewable partials. Retries and concurrent uploads converge. Original bytes and each accepted hand’s origin remain traceable. |
| R02 | Manual hand entry | Record seats, button, stakes, ordered events, known cards and results, with cash or tournament context. Unknown fields can remain unknown. Preview validation and save private drafts. Edits create a revision with provenance. |
| R03 | Session management | Create, rename, merge, split and reassign sessions. Suggest cash sessions using a versioned inactivity rule within the selected hero/source/unit stream. Show timezone and preserve manual overrides. Tournament entries link independently of session membership. |
| R04 | Historical player stats | Filter private hero or recorded live participant histories. Show selected hands, opportunities, numerator, denominator, exclusions and definition version. Drill down into contributing opportunities and actions. Participant identities are scoped to the owner and source. |
| R05 | Preflop and aggression | Expose VPIP, PFR, 3-bet, 4-bet, AF and AFq with the [specified denominator](STAT_DEFINITIONS.md). Handle sit-outs, blinds, short all-ins and reopening. |
| R06 | Continuation betting | Report flop, turn and river c-bet and fold-to-c-bet separately, including delayed turn c-bet as a distinct metric. Cover multiway leads, intervening raises, and aggressors already all-in. |
| R07 | Showdown stats | Show WTSD, W$SD and WWSF with explicit split-pot handling and known-outcome coverage. |
| R08 | Position | Group by position and number of dealt-in seats. Derive from the recorded button and seat order when supported. Keep uncertain position visible as unknown. |
| R09 | Dashboard | Show results and coverage over time, by session and by position. Chart, table and hand list share the active filters and metric versions. |
| R10 | Profit and loss | Reconcile net cash results with awards, contributions and returns. Keep currencies and tournament chips separate. Keep explicit expenses and tournament entry economics separate from the hand ledger. |
| R11 | All-in equity adjustment | Calculate adjustment for eligible, known-card single-board pots. Show the observed amount, adjustment, covered all-ins and exclusions. Defer unsupported side-pot, cashout or multi-runout cases until validated. |
| R12 | Advanced filtering | Combine typed filters for UTC/date, session, mode, stakes, currency, positions, seats, effective stack, known starting hand, showdown and canonical action sequences. Preserve filter settings in reports and handle unknown explicitly. |
| R13 | Hand replayer | Step and seek through observed events with stacks, boards, current actor, committed chips, returns and awards. Reveal only the cards supported at that point or clearly label a separate review view. Flag uncertain state from gaps and stop exact replay when the ledger is no longer defensible. |
| R14 | Starting-hand heatmaps | Map known starting hands to the 169 classes. Render counts, known-card coverage, selected metric numerator and denominator, and drill-down. |
| R15 | Equity and probability | Accept known pockets, board, dead cards and later weighted ranges. Reject duplicates and impossible inputs. Return win, tie, loss, expected pot share, method, sample count and seed when sampled. Distinguish event probabilities such as draw completion from equity. |
| R16 | Pot odds | Show call amount, eligible pot before calling and break-even equity from a validated snapshot or manual hypothetical inputs. Expose assumptions for rake and side pots. |
| R17 | ICM | Accept stacks and payouts, return prize equity and disclose external assumptions and calculation limits. Validate chip and prize conservation cases. |
| R18 | Tournament ROI and ITM | Use completed, known entries and results. Track reentries, refunds, fees, payouts and bounties independently. Report financial and finish coverage by currency. |
| R19 | Rule-based automatic notes | Replay versioned declarative rules over eligible evidence. Show rule, hand, actor, and observed sequence. Rebuild idempotently and preserve user-written notes. |
| R20 | Statistical leak detection | Flag deviations in the user’s study cohorts only after minimum opportunity counts and uncertainty checks. Explain reference population, limits, effect size and example hands. |
| R21 | Custom reports | Save allowlisted filters, dimensions, metrics, ordering and versions. Provide paginated rows, consistent snapshot totals and drill-down. |
| R22 | Export and backup | Export scoped CSV and a versioned authenticated archive of canonical data, raw sources and provenance. Preview and validate restore, deduplicate repeated restores and verify with cross-account isolation tests. |

## Shared acceptance criteria

- A rate with zero opportunities is unavailable. Zero observed successes with nonzero opportunities is 0%. Aggregates carry counts and separate unknown evidence from known ineligibility. Versions and filters accompany exports.
- Import validation bounds payload size, record count and single-record complexity. A failed record leaves no partially persisted canonical graph. Errors are actionable and raw content remains private.
- Cash amounts and chip movements reconcile exactly when complete. Negative amounts, duplicate observed cards, impossible action sequences, and cross-owner references trigger validation failures.
- Derived artifacts rebuild from specified revisions and inputs. Corrections invalidate affected reports, and readers see internally consistent versions.
- Authenticated owners can view, export, and delete their own data. Cross-owner requests cannot reveal data or confirm another owner’s file or hand exists.
- Key report and replay flows are keyboard accessible. Charts expose tabular results and keyboard-operable drill-down.
