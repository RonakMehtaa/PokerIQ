# Desktop analytical workspace

M12.2 introduces a desktop study home and My Statistics. The reporting screens use current owner-scoped evidence and the original statistical definitions. PokerIQ continues to show independently recorded cash flow in Sessions and Profitability.

## Review the design

[Before-and-after screenshots](product-audit/m12-2/README.md) · [Original design proposal](DESKTOP_REVAMP_PLAN.md)

- **Analysis** contains Overview, My Statistics, Hand History, Sessions, and Leak Analysis.
- **Study tools** contains Review Queue, Advanced Reports, Calculators, and Players.
- **Management** contains Import Data and Settings. Live Poker remains accessible from the sidebar and mobile header.

## Overview

Overview prefers imported cash history when no format, source, batch, session, currency or financial unit is explicitly selected and matching imported cash hands are available. Its default date range includes undated hands, and it reads the recorded hero across stakes. Cash and tournament units stay separate. The performance summary identifies the reconciled sample used for net winnings.

The primary chart uses the cumulative count of financially reconciled hands that can be ordered. In a single verified file, the recorded order can include undated hands alongside dated ones. Across unrelated files without chronology, the cumulative chart uses any dated sample. When no common timeline can be plotted, Overview shows net results by verified source file, counting each reconciled hand once. The plotted net and all reconciled net are shown separately when the monetary samples differ. Chart data exposes the exact displayed values behind the plotted line.

When a result is missing, the page identifies pending calculations or unreconciled settlement from the existing evidence and links directly to the relevant import where available. Use **Review affected import → Preview affected records** to inspect potential revisions from saved originals. Same-file upload alone cannot repair an unsupported parser variant. Recovery requires verified source semantics and an approved preview. Keep the page open when resuming calculations. [Overview screenshots](product-audit/m12-2-1/README.md)

## Use the workspace

1. Open Import Data, find a completed batch, and select **Details → Open Overview**. The scope bar shows the import and available dates. Use **Edit filters** for hero, unit, stakes, position, dates, and the other filters. **Reset filters** restores the initial report scope.
2. Read **Hands observed**, **Net winnings**, and the rate denominators. With an automatic financial unit, the monetary values describe one compatible unit. The frequency cards can describe all selected units. Select an explicit unit to scope both. Cash currencies and separate tournament chip units use independent net results.
3. Select **Money / chips** or **Big blinds** for the cumulative chart. Expand **Chart data** for the individual plotted values. Turn on showdown, non-showdown, unclassified or the supported all-in adjustment when available. Supported all-ins replace the observed award with expected award for a historical lock. An adjustment is a runout measure. The remaining results retain actual net.
4. Open **My Statistics** from the sidebar or select a rate from Overview. Use the Overall, Preflop, Flop, Turn, River, Showdown, Position, and Starting Hands tabs. The Position tab supports sorting and column selection. Stakes, pot type, stack depth and time comparisons remain available from Profitability.
5. Select a statistic and choose **Eligible**, **Successful**, **Non-success**, or **Excluded** where applicable. Each row can open in the existing replayer. **Return to report** restores the filters and selected evidence bucket.
6. Expand **Data readiness** to check complete, partial, reconciled, ready, pending and undated counts. **Continue calculations** runs bounded requests as long as the page stays open. A selected import uses its own checkpoint. The unscoped action advances account-wide core and advanced evidence. Import Data still handles recovery and reprocessing.

All dates includes undated hands. The cumulative chart normally orders by UTC. A verified single-file sample can use the retained record sequence when some or all hands have no UTC timestamp. Across unrelated or unverified undated samples, the totals remain available and the timeline omits those hands. Both a zero observed frequency and an unavailable rate have explicit display states. Small samples remain descriptive.

## Verification

The 38-hand fixture contains 36 saved hands, 34 complete and reconciled hands, 26/34 VPIP, 20/34 PFR, and 8/8 three-bet. The Overview shows USD −31.40 across 30 settled USD hands and −1200 chips across four settled tournament hands. The browser checks that the eight VPIP misses match eight replay links, the selected hero and stake scope survives navigation, and two undated reconciled hands contribute USD +6.40.

Warm local Chromium measurements used a production Next.js build, loopback Supabase, and 5,000 active synthetic cash records with core and advanced evidence. Overview displayed verified counts in **960–1265 ms** over four runs. My Statistics displayed verified counts in **998–1144 ms** over four runs. An authenticated standalone SQL call for the same Overview returned in **1.91 s**. The measurements are local and do not determine production capacity.

The [SQL benchmark](../supabase/benchmarks/study_reports.sql) accepts `-v workspace=1 -v hands=10000` or `-v workspace=1 -v hands=50000` in the isolated local Supabase container. The benchmark builds and rolls back a lightweight synthetic fixture with one hero seat and two currencies. Its scoped query selects USD hands in the first month.

| Synthetic hands | Full Overview | Scoped Overview (372 hands) | Scoped core statistics | Scoped advanced statistics |
| --- | ---: | ---: | ---: | ---: |
| 10,000 | 1.55 s | 176 ms | 53 ms | 50 ms |
| 50,000 | 18.51 s | 516 ms | 197 ms | 185 ms |

The 50,000-hand unfiltered Overview remained slow in this SQL benchmark. It measured query execution only. One earlier cold run of the 5,000-hand SQL query took 19.23 s. If the report query fails, Overview keeps the scope controls available so a smaller range or a single import can still be selected.

The release follow-up removed a second active-revision lookup when matching an import. On a clean local schema with 104 synthetic hands, including 36 in one batch, the scoped SQL call dropped from 9.47 s to 2.21 s.

The production import format still has unresolved source syntax around the first unknown action, forced posts, settlement and timezone. M12.2 uses the evidence already available. [Import investigation and recovery](IMPORT_RECOVERY.md) · [M11 limits](LARGE_IMPORTS.md)
