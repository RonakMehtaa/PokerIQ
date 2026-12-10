# Financial reports

## Accounting

- **Session poker result** uses actual cash-out or payout less initial and additional buy-ins. A result becomes available after the session ends and both sides of the ledger are known. Enter an explicit zero cash-out for a full loss.
- **Net session result** subtracts recorded expenses, tips and tournament fees, and adds recorded rewards, refunds and bounties. A blank adjustment remains unknown in the adjustment totals. Live cash rewards can include reported rakeback. Stack checkpoints are observations. Blind changes and checkpoint timestamps reflect entries recorded in Live Poker. Older extra buy-ins may have no timestamp.
- **Reconciled hand result** uses eligible contributions, returns and awards from the active canonical revision. Hand results do not describe account balance changes. Missing rake, fees, and promotions stay unknown. The separate **reported partial result** comes from the user's hand observation.
- Session cash, tournament cash and each tournament chip unit are reported separately. The same hand cannot contribute money to the session ledger. BB/100 uses the exact sum of per-stake net divided by its big blind, then divided by qualifying hands and multiplied by 100. BB charts display decimal values. Money is carried as integer minor units and hourly amounts are rounded only for display.

## Time and coverage

Reporting uses the Settings timezone, saved in the current browser. Session profit is attributed to the finish date. An active session is listed on its start date. Date ranges include the selected local end day. Undated hands can appear in all-time totals and the all-time chart. Aggregate hourly profit divides net from sessions with both a finalized result and positive recorded duration by those sessions' total playing time.

The representative view uses imported evidence and retains partial records only where the metric qualifies. The descriptive view can include eligible manually recorded evidence. Selective session details keep representative VPIP and PFR unavailable. Showdown and non-showdown require confirmed advanced evidence. Unclassified hands remain in the same reconciled sample so the three buckets reconcile to net. Pending derivation remains visible. Game format and reliable online session grouping depend on source metadata.

Session risk metrics follow finalized results in chronological order within one unit. The cumulative high starts at zero. Drawdown is the distance below the prior high. The losing streak resets at any non-losing result. Monthly variability is population standard deviation across months with known results, shown after three observations. Comparisons describe recorded samples.

## Query and export limits

Charts retain endpoints and cumulative extrema with up to 160 plotted points. The drill-down table gives access to the underlying records. Session and hand views page results. Grouped reports show up to 120 groups. Filtered CSVs use the same formula-safe encoder as the portable archive and include the accounting basis, unit, applied filters and applicable evidence versions. CSV exports of more than 10,000 rows require a narrower selection. Full recovery still uses the existing portable archive.

## Local benchmark

The synthetic benchmark used 10,000 hands split across CAD and USD, 570,000 evidence rows and 100 session ledgers. On the development machine with local Supabase, the hand overview query took 1.17 s with per-hand points, the grouped weekly big-blind query 716 ms, the session report with calendar 16 ms, the session detail 35 ms, and a page of financial hand evidence 521 ms. These measure database execution only.
