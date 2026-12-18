# Historical study reports

[Player Analysis workflow and verification](product-audit/m12-5/README.md)

Open **Players → Hero profile** to review the hero seats identified in your private records. The directory searches owner-scoped aliases and source identifiers, with server-side filters and pagination. Identities remain separate across source namespaces. An opponent profile can open a comparison against the hero. Add one more historical identity from the comparison filters.

**Reports → Positional report** separates canonical preflop positions, heads-up postflop action position, and multiway action order. Use the headers to sort and the visible-column controls to change the table. A player-hand can contribute to multiple relative action cohorts when its observed decisions span those cohorts. Eligible hands in relative reports use the aggression-frequency evidence supported by that action group.

**Reports → Starting-hand matrix** displays the 169 standard NLHE classes. Pairs are diagonal, suited hands are above the diagonal, and offsuit hands are below it. Open a cell for its opportunity counts, known result, recorded positions, and supporting hands. Arrow keys move between cells. A class needs two distinct known hole cards. Revealed historical opponent cards can be selectively observed and do not establish a complete range. Pending advanced derivations and unknown or partially known cards are disclosed separately.

Date, game type, source, currency, stakes, dealt-in count, table capacity, position, session, coverage, effective stack, and pot type share validated URL filters. The sample selector defaults to representative histories for playing frequencies. Recorded-sample mode includes supported selective and reconstructed observations and describes only the recorded sample. Recorded hand counts and reconciled financial results retain their own labeled scopes. Active live sessions remain outside study reports until finalized, and editing a hand preserves the recorded sampling classification.

Expand a metric to read its definition, numerator, denominator, qualified sample and exclusions. Open the numerator, denominator, or exclusions link to inspect the source hands and recorded actions. A missing rate is unavailable. A 0% rate has eligible opportunities and zero successes. The small-sample label uses fewer than 20 opportunities for presentation only. It does not grade player tendencies. Financial rows are scoped to one currency and minor-unit scale, or a single tournament chip unit. Reports list up to 32 financial units per selection. More selective date, game, or session filters help surface a particular unit in a large library.

The reports aggregate existing core and advanced versioned evidence from the current active revisions in a single database statement. They sum raw inputs before dividing in the existing exact-result engine. A matrix query groups all 169 classes at once. Comparison returns up to three cohorts in a single call. Evidence pages return bounded results and link to the canonical hand detail. Pending work uses the existing bounded calculation controls.

## Local synthetic benchmark

The rollback-only benchmark uses 10,000 synthetic hands, three recorded seats per hand, two currencies, 169 classes, and 570,000 core and advanced evidence rows covering the metrics requested by the harness. Run `supabase/benchmarks/study_reports.sql` through psql on the local Supabase container’s Unix socket.

| Query | Local time |
| --- | ---: |
| Hero profile, both versions | 1,170 ms |
| Preflop positions | 775 ms |
| Relative positions | 638 ms |
| All starting classes | 751 ms |
| Starting classes with position, currency, and table-size filters | 329 ms |
| Hero and two historical players | 2,748 ms |
| Directory search | 870 ms |
| Known AQs hand page | 449 ms |

M4.1 measured an 864 ms core aggregate and M4.2 a 2,389 ms advanced aggregate on their single-player-per-revision fixtures. M5 returns grouped cohorts and both versions where applicable, uses a different evidence mix, and excludes hosted transfer latency. The three-player comparison reads up to 30,000 selected player-hands in this fixture. It costs more than a single profile. These measurements are local, with original synthetic data and no production test records.
