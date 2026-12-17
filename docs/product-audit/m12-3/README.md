# M12.3 My Statistics

The previous production report exposed validated rates and evidence, but placed long definitions alongside equal-priority tables. Position and street reports occupied separate top-level tabs. The starting-hand grid opened a hand count without showing how those hands played or where they occurred. The redesign puts the most useful rates and comparisons first and keeps definitions, exclusions and versions close to the supporting hands.

## Screenshots

The paired captures use the same original synthetic import. The baseline is production commit `a7fe1e2`. The new report uses desktop Chromium at 1440 × 900 unless a different width is specified.

| View | Previous | New |
| --- | --- | --- |
| Summary | [Before](before/summary.webp) | [After](after/summary.webp) |
| Preflop | [Before](before/preflop.webp) | [After](after/preflop.webp) |
| Postflop | [Before](before/postflop.webp) | [After](after/postflop.webp) |
| Showdown | [Before](before/showdown.webp) | [After](after/showdown.webp) |
| Starting Hands | [Before](before/starting.webp) | [After](after/starting.webp) |
| Supporting hands | [Before](before/supporting.webp) | [After](after/supporting.webp) |

Desktop Summary at [1280 × 800](after/desktop-1280.webp), [1440 × 900](after/desktop-1440.webp), and [1920 × 1080](after/desktop-1920.webp).

## What to review

1. Open **My Statistics** after importing a completed session. The default Summary shows the current scope, observed hand count, key rates, positional VPIP and PFR, and evidence-linked observations.
2. Open **Preflop**, then **3-bet**. Compare Eligible, Successful and Non-success. Open a replay and select **Return to report** to recover the metric and scope. Use the Preflop opener selector for steal and blind-response evidence.
3. Open **Postflop** and select Flop, Turn or River. Compare action position, flop players, pot type or effective stack. Each cell displays its own opportunities and links to the same filtered evidence.
4. Open **Showdown**. WTSD measures participation after seeing the flop. W$SD and WWSF count positive pot awards, including split shares. The financial comparison uses reconciled net and shows unavailable buckets as unavailable.
5. Open **Starting Hands**, switch between RFI, net BB and BB/100, and select a class. The detail shows opportunities, financial coverage, recorded positions and supporting hands. A dot means unobserved, a dash means unavailable, and a numeric zero means an observed zero.
6. Open **Position report** for sortable positions, or expand **Coverage and calculation details** for provenance and the existing detailed evidence workspace.

## Evidence behavior

My Statistics uses the existing owner-scoped core and advanced evidence, current hand revisions, shared analytical scope, position and matrix queries, financial reconciliation, and replay queue. Rates sum the raw successes and eligible opportunities in each cohort. Net BB recovers exact total big blinds from the existing BB/100 result and covered hand count. Cash is kept by currency, and tournament chips stay separate. A known position can have recorded hands without eligible evidence for every rate.

Observations describe exact observed counts and link to both sides of a comparison. A small-sample label appears below 20 eligible observations and has no strategic or statistical-significance interpretation. The existing diagnostic engine remains available for future work with qualified benchmarks. Opener filtering uses existing steal positions and does not infer an opener for unrelated reraises or calls. The action-position comparison uses heads-up decisions. Multiway decisions retain their first, middle or last position in Scope. The existing reconciled-net drill covers the financial sample, including hands with an unclassified showdown outcome.

No schema migration or data backfill is required.

## Local validation

The import-based golden fixture includes complete hands, discarded partial records, separate tournament chips, and undated cash hands. It verifies 26/34 VPIP, 20/34 PFR, 8/8 three-bet and 18 recorded Button hands with a smaller reconciled subset. Browser coverage includes empty and pending scopes, player, date, stakes and position filters, a 169-class matrix, contextual drill-down, replay return, and no document overflow at the three desktop sizes.

A separate synthetic dataset contains one dated completed hero record per day across six positions. Each benchmark scope starts at record 1 and ends at the stated sample size. Independent fixture rules count three-bet opportunities where the record index modulo 3 is nonzero and successful three-bets where the index is also a multiple of 5. The observed counts and six positional totals were checked in Chromium. Times are single local navigations to checked rendered content on a production build with local Supabase.

| Hands | Three-bets / eligible | Summary | RFI matrix |
| --- | ---: | ---: | ---: |
| 10 | 2 / 7 | 752 ms | 424 ms |
| 100 | 14 / 67 | 381 ms | 310 ms |
| 1,000 | 134 / 667 | 414 ms | 421 ms |
| 5,000 | 667 / 3,334 | 815 ms | 841 ms |
