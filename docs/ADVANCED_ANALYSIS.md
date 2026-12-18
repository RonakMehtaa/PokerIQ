# Advanced Analysis

Open **Reports → Custom report builder** for the completed-hand explorer and custom reports. The same configuration drives matching hands, sample totals, grouped metrics, replay queues and exports. Save a search or report to reopen it against current active revisions. CSV files represent the snapshot at generation time. Portable archives include saved configurations and remap saved player and session filters when the corresponding records are restored.

The report library also offers [ready-made historical reports](product-audit/m12-6/README.md).

## Filters and evidence

Filter version 1 allows nested AND and OR groups, group negation, equality, inequality, inclusion, exclusion, inclusive ranges, numeric comparisons, literal notes search, and explicit known or unknown tests. Dates use whole UTC days. Monetary inputs use major currency units paired with a currency and minor scale, such as USD:2. Chip results remain separate by tournament. Unknown comparisons propagate through groups using SQL three-valued logic. A negated or exclusion filter matches only when there is sufficient known evidence. Use an explicit unknown condition to include unknown values.

The explorer uses active canonical revisions and excludes unfinished live sessions. It uses core and advanced evidence for action opportunities, existing contextual evidence for positions, pot classes and opening depth buckets, and signed M8.2 evidence for all-in outputs. A player filter specifies a recorded participant. Rates and monetary values describe the recorded hero. Exact multiway stack or SPR filters require a defensible opponent reference. This release provides these numeric measures for heads-up opening positions only, and the existing effective-stack bucket uses the deepest known dealt-in opponent. Remaining stack and SPR are measured at the flop opening, before any flop wager.

Board texture is evaluated only on the requested street prefix from the first recorded board runout. A classification needs all cards for that prefix. Paired means at least one repeated rank; connected means distinct consecutive ranks, including Ace-low sequences. High ranks are T through A. Flop suits distinguish one, two and three distinct suits. The category filter uses the five-card board itself. Hole-card filters use known hero cards.

Sequences use two to five chronological betting-decision steps. Forced posts, board deals and settlement events are outside that decision order. Consecutive means adjacent betting decisions; ordered sequences may skip known decisions. The conservative sequence scope requires recorded blinds, known contributions, continuous event numbering and no unresolved parser gap markers. Generic all-in events and explicit all-in flags both match the all-in step. A generic all-in receives no inferred call, bet or raise action label. Faced-bet filters use the opportunity on the corresponding response metric. Positive action filters use its observed outcome.

## Samples and reports

The representative rate basis counts complete imported histories with qualified evidence. Descriptive rates may include selective and manually reconstructed hands, with counts and warnings. The matching sample and its reconciled financial totals preserve otherwise eligible recorded hands. Filters on related outcomes and opportunities produce descriptive conditional frequencies. Side-by-side comparisons disclose overlapping hands. Rate differences and shared charts require the same sampling basis. Financial comparisons require the same currency and scale or the same tournament chip unit. Rate differences are measured in percentage points.

The registry records each metric's version, evidence, denominator, unit, accounting basis and available grouping dimensions. Rates sum qualified numerators and denominators before division. BB/100 divides each qualified result by its own big blind before averaging. Adjusted net retains the reconciled actual on hands without a covered adjustment. Monetary values travel as decimal strings and round at display. Charts use the leading metric with one accounting unit. The grouped comparison chart supports two secondary categories, with the table available for wider breakdowns. Starting-hand heatmaps reuse the keyboard-accessible matrix.

## Query and portability

One authenticated, read-only statement materializes active observations and assigns both samples. The same snapshot supplies population counts, denominator and numerator aggregates, financial totals, exclusions, pending work, group results, and the requested row window. Subsequent pages, saved reports, exports and replay steps intentionally read a fresh snapshot. Replay uses the existing queue navigation and detects changes that move the expected hand. Its return link preserves the analysis definition and drill-down.

The server and database validate allowlisted fields and bound nested filters, sequences and result size. Queries never interpolate executable filter fragments. Report inputs are capped at 18 conditions per sample, up to two bounded sequences and two grouping dimensions. The workspace supports up to 15,000 candidate hands after basic date, source, mode and currency filters narrow the scan, 400 grouped rows, 24 hands per page and 5,000 exported hand rows. Narrow the filters when a grouping or SQL time limit is reached. Query metrics stay separate by accounting unit. Returned lookup options are capped at 100 recent sessions and 150 player identities. Unsupported saved versions remain downloadable and deletable.

## Verification

Run `npm test -- src/application/poker/analysis/analysis.test.ts` for the configuration contract. Run `npx --yes supabase@3.5.0 test db` for weighted aggregation, active revision changes and tenant boundaries. The targeted browser suite uses synthetic data and covers archive restore and queue navigation. The rollback-only 10,000-hand SQL benchmark runs with `docker exec -i supabase_db_pokeriq psql -X -U postgres -d postgres -v analysis=1 < supabase/benchmarks/study_reports.sql`.

The local Apple Silicon benchmark used 10,000 hands, 53,336 events and 570,000 existing evidence rows. It used the owner/revision/seat indexes for events, cards and evidence. The plan spent most of its time projecting evidence and cards across broad samples. No new index was required for the milestone.

| Workload | Local SQL runtime |
| --- | ---: |
| Date filter and page | 1.19 s |
| Date, currency and position | 0.62 s |
| Nested filters and action sequence | 9.96 s |
| Two-dimension report | 13.19 s |
| Overlapping comparison | 23.73 s |
| Deep unfiltered page | 17.44 s |
| Numerator replay queue | 7.82 s |
| 5,000-row filtered CSV payload query | 4.12 s |

These timings are local and include contention from concurrent local verification. The broad cases can reach a hosted statement timeout. Narrowing with basic filters avoids projecting evidence for unrelated hands. The application reports a timeout instead of displaying partial results.
