# M12.5 Historical Player Analysis

## Audit findings

The M5 directory showed identity, dates and coverage without playing rates. The profile placed most eligible-action metrics inside disclosure groups and offered little context for interpreting a player’s sample or describing shared hands. The core and advanced engines already emitted evidence for recorded opposing seats. Action evidence depends on observed decisions and legal opportunities. The browser fixture verifies an opponent’s 0/1 VPIP with no revealed cards.

Import identity upserts use the owner, source namespace and source key. Stable source labels recur across hands and sessions while identical display labels in separate namespaces remain separate. Older inputs could store placeholders as durable identity keys. Explicit anonymous and masked keys are now excluded from the longitudinal directory, profiles and comparisons. Their original hands remain available. A source-scoped label establishes continuity in the records, with no claim about real-world identity. Pending core and advanced work are shown separately and use the existing resumable calculation controls.

## Use the reports

1. Open **Players**, search a name, and adjust minimum hands, columns or **Scope**. Sort a rate by its header or sort by most observed hands. Directory requests return at most 26 rows, including the pagination marker.
2. Open a player. Summary states the observed counts alongside each rate. **Preflop** expands positional and blind-play evidence. **Postflop** separates Flop, Turn and River and supplies action-position, pot and flop-player filters. The heads-up chart describes its own qualified population.
3. Open **Encounters** and choose an encounter row to see recent supporting hands. Same-table hands require both identified seats to be dealt in. Both-voluntary hands require qualifying positive VPIP evidence. Shared pots require explicit eligibility or a reconciled ledger with both nonfolded net contributions. A shared hand with a pot of three or more eligible seats counts as multiway. Shared showdown requires evidence for both seats. The financial columns report hero’s full hand result, with cross-player transfers outside their meaning. The report keeps cash currencies and each tournament’s chips separate. Cash net BB and BB/100 use the covered hand’s own blind.
4. Open **Revealed cards**, select a class, and inspect observed actions, positions and showdown rates. The matrix covers only recorded opponent hole cards, whose availability depends on showdown or other disclosure. It cannot establish a complete range.
5. Choose **Compare with hero** or open comparison from the directory. Add a second opponent and optionally hide hero. Use shared game, table and stake filters. Values are weighted by opportunities and small samples remain descriptive.

The default rates come from existing core and advanced evidence on active revisions. No metric-definition version changes were needed. One migration adds server-side directory aggregation, source-label qualification, and encounter reporting with bounded supporting links. Existing permissions and owner checks remain in force. The roster includes recorded seats; the observed count can exceed the denominator of any specific metric.

## Screenshots

The before captures use an isolated synthetic account on the prior production release. The after captures use the isolated local production build.

- [Previous directory](before/directory.webp) and [previous profile](before/profile.webp)
- [Directory](after/directory.webp), [player at 1280 × 800](after/player-1280.webp), [1440 × 900](after/player-1440.webp), and [1920 × 1080](after/player-1920.webp)
- [Preflop](after/preflop.webp), [Postflop](after/postflop.webp), [Encounters](after/encounters.webp), and [revealed cards](after/revealed.webp)
- [Comparison](after/comparison.webp) and [pending evidence](after/pending.webp)

## Performance and verification

A separate fixture contained up to 5,000 completed cash hands with three source-scoped seats per hand. Every other eligible decision was marked positive for the sampled opponent. The benchmark independently verified 50% and the exact counts in the server-rendered directory and profile. Results are local single Chromium navigations against the production build and a local database.

| Hands | Directory | Player profile |
| --- | ---: | ---: |
| 100 | 475 ms | 459 ms |
| 1,000 | 387 ms | 396 ms |
| 5,000 | 1,035 ms | 1,169 ms |

The SQL regression covers pending evidence, unknown-card actions, source identity separation, minimum and rate sorting, genuine shared pots, scope, separate financial units, and cross-account isolation. Browser fixtures exercise the actual import and derivation workflow, known and unknown opponent cards, repeated source identities, supporting hand examples, comparison, and the three desktop widths.
