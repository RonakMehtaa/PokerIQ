# M12.6 Ready-made historical reports

The previous Reports page linked to the custom builder and a few standalone tools. Grouping, filtering, weighted aggregation, and supported decisions already existed in M9.1. The library now puts common historical questions first and sends report configuration, saving, and hand drill-down through that existing engine. All-in variance continues to use the signed M8.2 adjustment pipeline.

## Screenshots

The captures use isolated synthetic accounts. The before captures show the deployed library and builder. The after captures show the local production build.

- [Previous library](before/library.webp) and [builder](before/builder.webp)
- [Report library](after/library.webp) and [pending evidence](after/pending.webp)
- Profitability by situation at [1280 × 800](after/situation-1280.webp), [1440 × 900](after/situation-1440.webp) and [1920 × 1080](after/situation-1920.webp)
- [Preflop action](after/preflop.webp), [blind defense](after/blind.webp) and [starting hands](after/starting.webp)
- [Positional advantage](after/position.webp), [pot type](after/pot.webp), [pot and stack size](after/stack.webp) and [board texture](after/texture.webp)
- [River and showdown](after/river.webp) and [all-in variance](after/variance.webp)

## Report scope and accounting

The reports use active completed hands and the existing weighted numerator and denominator definitions. Choose a currency or one tournament's chips for a monetary chart. Monetary totals remain separate by unit, and the ready reports also retain cash currency separation in net BB and BB/100. Grouping uses at most two dimensions and includes unknown groups when the grouping evidence is unavailable.

The primary preflop category is exclusive. The priority is four-bet, three-bet, limp-call, blind call against a steal, cold call, open raise, open limp, other voluntary entry and no voluntary entry. Pending and unclassified hands remain separate. Individual rates use their own eligible populations. Blind response groups document the first qualified fold, call or raise against a steal. Their net values cover the entire hand, including the forced blind. Decision-relative accounting is deferred.

Opener and sizing filters describe the first recorded preflop raise when the projected evidence supports it. Raise-to bands are under 2.5 BB, 2.5 to under 3.5 BB, and 3.5 BB or higher. Final gross pot bands are under 10 BB, 10 to under 25, 25 to under 50, 50 to under 100 and 100 BB or more. Flop opening heads-up SPR bands are under 2, 2 to under 5, 5 to under 10 and 10 or more. Set numeric bounds in the decision filters to customize the sample. Turn and river SPR and exact multiway SPR are deferred. The final pot is an outcome classification.

Positional advantage uses hand-level first flop position. Grouped action rates retain their own eligible populations. Turn and river texture groupings limit the report to metrics from the corresponding street. The river report links to the existing replay for supported decision pot odds. Standard all-in variance retains its existing coverage rules and chronological constraints.

## Acceptance steps

1. Open **Advanced Reports**, choose **Profitability by situation**, and set an import, session or date range in **Scope**.
2. Change **Group by** and **Chart measure**, select a chart bar or table row, and verify the supporting hands match the visible situation.
3. Save the report and reopen it from **Saved reports**. Confirm the scope and grouping are restored.
4. Open **Starting-hand profitability**, choose **Net BB** or **RFI**, then select a known class. Review **Blind defense**, **Pot type analysis**, **Positional advantage** and **All-in variance** for the same compatible scope.

## Players incident

Production runtime logs identified the Players directory query as the failing request. A read-only aggregate showed about 341,000 evidence rows across 948 hands in the affected library. On a similarly dense isolated fixture, the optimized listing returned identical counts in 0.40 seconds, down from 2.80 seconds. The deployed fix avoids unnecessary context lookups for the common listing and bounds metric reads by indexed seat and version keys. Production browser smoke used a separate synthetic account.

## Verification and performance

The SQL checks compare the fast profitability projection with the full Explorer for the same groups and total rows. They also check exclusive preflop groups, raw weighted opportunity counts, incompatible cash units, and cross-account isolation. Browser checks cover every template, the saved scope round-trip, and links to supporting hands.

| Synthetic completed hands | Local SQL query | Local profitability first render |
| ------------------------- | --------------: | -------------------------------: |
| 100                       |          234 ms |                           571 ms |
| 1,000                     |          744 ms |                           922 ms |
| 5,000                     |        2,917 ms |                         3,051 ms |
| 10,000                    |        6,297 ms |                         5,762 ms |

The SQL statements and Chromium navigations were timed in separate local runs against synthetic data, so the numbers are independent. The profitability template uses a smaller evidence projection when the selected scope and groups support it. The full Explorer and reports that need board, action, batch, or detailed stack context use the shared full projection. The initial full-projection 5,000-hand profitability test hit the database time limit. Narrow the sample if a larger full-projection query reaches the limit. Hosted large-library timings remain unverified.
