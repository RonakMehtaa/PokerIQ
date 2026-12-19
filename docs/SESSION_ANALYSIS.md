# Universal analytical scope and session comparisons

## What the audit found

The workspace already had URL scopes for most analytics, manual session assignment, a PokerCraft grouping workflow, canonical source timestamps, and separated session cash-flow and hand-ledger reports. The scope accepted only one session ID, omitted Players from sidebar propagation, and some use cases fell back to legacy date filters or ledger-scope summaries. M9.1 already had active cohort membership and weighted tallies. M9.2 already had overlap, session resampling, composition checks and evidence readiness. The session comparison view composes these capabilities.

## Scope contract · M12.7

- `analyticalScope(query, now)` normalizes the shared URL into serializable `params` and a database filter. Reusable sample translation lives in `scoped-sample.ts`. Shared navigation carries calendar, session, game type (cash or tournament), table capacity, financial unit/currency, exact blinds, source, hero selection, import and representative/descriptive sampling. Page-specific views retain their contextual filters when applying scope locally.
- Today and Yesterday are UTC calendar dates. Last 7 and Last 30 include today and end at tomorrow’s UTC midnight. Custom ranges are inclusive at both date-picker endpoints and query half-open intervals. An accurate UTC timestamp takes precedence. With no verified UTC timestamp a source clock may supply the calendar day for filtering. This never writes a UTC timestamp. Include unknown times explicitly with ranges or select only hands without verified UTC time. Lifetime scope does not impose a date gate.
- `session` identifies one group. `sessions` accepts a bounded union of up to ten owner-scoped session IDs. Latest selects the most recently ended session by trusted end time, then start time and stable ID. These filters intersect date and other dimensions where applied. Unknown dates remain accessible through explicit session membership. Each hand is counted once through its active revision and canonical membership. Session times may overlap when multiple tables were played. Membership, rather than overlap in clock times, determines the session.
- Imported grouping remains explicit under Import Data. It groups per source, table, stakes, hero and format with a 60-minute maximum gap and verified dates, even across midnight. The Hand History session assignment workflow remains available. This milestone does not infer group assignment for hands without dates or substitute an import date for play time. The analytical session list reports the recorded UTC date or Undated. Live sessions can provide recorded elapsed duration. Imported first/last hand times do not establish duration.

The primary routes using shared Scope are Overview, My Statistics, Leak Analysis, Players, Reports and its ready-made views, Sessions and its analytical drill-down, and Hand History. The custom report builder starts from the current URL scope when opened without a saved or embedded configuration. Explicit saved configurations own their own filters. The historical comparison form owns the dates and sessions of each sample. Its shared bar specifies the game context. Legacy financial ledger views remain available separately, with their original report-zone controls. Cash all-in variance uses the shared URL when entered from analytics and retains its original cash-only evidence rules.

## Reading the results

**Sessions** lists hand-ledger net, cash BB/100 at recorded blinds, covered hands, game and stakes. Cash units and individual tournament chip units remain separate. Profitability sorts within financial unit. **Session ledger** opens the existing cash-out, expense and time records. Session detail uses the Overview projection for dated cumulative results and optional signed all-in adjustment. It adds grouped pot contributions and qualified decision counts from the ready-made reporting engine. Mixed-unit session charts show one selected unit at a time. An undated hand can contribute to a total without contributing a time-series point.

**Historical comparison** accepts one group or up to ten sessions on each side, or inclusive date ranges. The previous-30-days preset ends before the selected session starts and explicitly excludes its members. A custom session versus a date baseline excludes selected current sessions by default. Explicit session-vs-session selections can overlap. The report discloses overlapping active hands and suppresses comparison differences in that case. Hand counts, monetary amounts, net BB, cash BB/100, and eligible decision fractions use current evidence. Reports add raw opportunity numerators and denominators before division. Financial rows compare only matching units. An adjusted result needs signed coverage and shows the actual result for uncovered hands in its row’s accounting basis.

Context mix flags use a total-variation distance of 0.25 or more. They describe differences in scope such as table capacity, positions, stakes, stack bins and cash/tournament mix. Rate relationships are descriptive. Stronger preflop statements reuse M9.2 where the exact cohort can be evaluated, minimum samples and coverage are satisfied, and the samples do not overlap. Small samples can still produce useful descriptions, prior-calculation counts and examples. Profitability is an outcome and does not establish decision quality. Supporting links carry the exact samples into existing Advanced Analysis.

**Historical trends** display up to 120 recent dated session values in play order. Choose a financial unit and switch between session net, cumulative net, and rolling VPIP. Cumulative net starts at the beginning of the selected dated scope, even when only the recent portion is drawn. Rolling VPIP divides the sum of actions by the sum of eligible opportunities across the current and previous four sessions in that unit. Missing observations create gaps. Undated sessions remain visible in the session list.

## Reusable interface for M13

The report services expose explicit owner-scoped membership, active revisions, weighted metric evidence, conditional groupings, financial units, readiness and stable evidence links. `comparisonScope` builds two independently validated samples. M9.2 owns inferential safeguards. A future rules engine can consume these contracts without a new statistics implementation or data cache.

## Acceptance

1. In **Sessions**, change the date preset or select multiple table sessions and apply. Open **Analyze selected sessions** and navigate to **Overview**, **Players**, **Leak Analysis** and **Reports**. The selections should stay in the URL.
2. Open one session. Review the reconciled result, win rate, position and pot-type breakdowns, the dated curve, and calculation coverage.
3. Select **Compare history**. Try the latest-session and weekly presets, then choose custom samples. Compare distinct sessions first and then include one session in both samples to see the overlap disclosure.
4. On **Sessions**, choose **Rolling VPIP** under **Historical trends** and inspect the opportunity count on each point.

See the [M12.7 verification record](product-audit/m12-7/README.md) for screenshots and measured scope.
