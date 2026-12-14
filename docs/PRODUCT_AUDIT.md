# PokerIQ product audit

December 13, 2026 · Desktop historical analysis

**Verdict.** Fix the import-to-results workflow before redesigning the reporting surfaces. The production import stored 36 partial hands, calculated core evidence for eight, and created no session membership. Some metrics correctly have no defensible value. The interface makes it hard to tell which records were stored, which are awaiting calculation, and which cannot support a metric.

[Desktop revamp plan](DESKTOP_REVAMP_PLAN.md) · [Screenshot index](product-audit/README.md) · [Interactive design prototype](product-audit/proposed/index.html)

## Evidence and access

- Production responded as PokerIQ 1.1.0 on commit `7fb287fdd9ac1c8fc03b001d546d8d03e773e34e`. The deployed private workspace redirected an unsigned request to sign-in. The audit used production database access in read-only mode and found exactly one manifest matching 38 detected and 36 imported. It inspected sanitized diagnostic codes, aggregate evidence status, timestamp coverage and session membership. It did not fetch original bytes, private account identifiers, or the user's session cookie. No production writes, resets, exports, reprocessing, or deployment took place during this audit.
- No authenticated browser session for the user's account was available. The authenticated screenshots show a local account on the M11 build. Its original synthetic 38-hand file yielded 36 complete hands and two intentional validator failures. The browser checked the state after one eight-hand calculation pass and a second view after full derivation. The synthetic test reproduces the workflow and visibility issues. Its accepted hands were intentionally richer than the production import.
- Browser coverage included 16 major workspace pages at 1440 × 900. Overview, Statistics, Hand History and Advanced Analysis were also captured at 1280 × 800 and 1920 × 1080. Those tested pages returned 200 and had no page-width overflow. The audit focused on rendered desktop interaction and keyboard discoverability. It was not a full screen-reader or WCAG certification.

## The 38-hand import

| Measure | Production result |
| --- | ---: |
| Detected and processed | 38 / 38 |
| Fully accepted | 0 |
| Stored as partial | 36 |
| Rejected | 2 |
| Duplicates, conflicts, unsupported | 0 each |
| Stored hands with identified hero seat | 36 / 36 |
| Stored hands with a usable UTC timestamp | 0 / 36 |
| Stored hands linked to a session | 0 / 36 |

Records **11** and **38** were rejected as `invalid_blind_post` at event ordinal `events.2`. Both recorded the ledger's standard-blind uniqueness, ordering or distinct-seat invariant. This particular message rules out the separate blind-amount-versus-stakes invariant. Each also recorded unknown timezone, unrecognized line and missing metadata warnings. All 36 partial hands carried those three warning families too.

The adapter recognizes explicit syntax for small blind, big blind, antes, straddles and dead blinds. The ledger then checks the order, seat and amount of standard blinds. The current diagnostic merges several distinct invariant failures. No safe conclusion can be drawn about whether these two originals contain an actual invalid posting sequence or a legitimate forced bet the adapter classified as a standard blind. The next engineering step is a hand-authored sanitized fixture for each plausible branch and a regression with the exact layout only if the user can provide a permitted redacted excerpt. Keep ledger validation strict. Distinguish duplicate blind, reversed order, and same-seat classification when reporting it. [PokerCraft adapter](../src/application/poker/parsing/pokercraft.ts) · [Ledger](../src/domain/poker/ledger.ts)

The existing Import page separates files and diagnostics, but the completion phrase obscures two important facts. The 36 are partial, and completion of ingestion does not imply readiness of statistics. Replace the summary with `38 detected · 36 stored as partial · 2 rejected` and a separate evidence progress line. Each rejected record should have a source ordinal, a plain-language reason, and a clear next action. Download original remains secondary and private.

## Why statistics were missing

| Step | Actual result |
| --- | --- |
| Upload and validation | All 38 were processed. Only 36 were publishable as partial evidence. No duplicate or unsupported record explains the difference. |
| Canonical storage and hero mapping | The 36 partial hands have a hero seat. Their cash currency is USD. This is not an absent-hero or cross-currency problem. |
| Timestamp and grouping | All 36 lack a usable UTC time. A date-restricted report can exclude them. They have zero session memberships. The import file is the currently defensible group. |
| Evidence processing | Eight core revisions were ready. Twenty-eight had no core run. No advanced runs were present. This batch's derivation checkpoint was null. M11 marks newly initialized batches for foreground derivation. The old batch did not have that state. The observed eight are consistent with one manual batch, but the audit cannot establish who triggered it. |
| Coverage and denominators | Across the eight ready hero revisions, VPIP was **1 / 1** with seven preflop-indeterminate exclusions. PFR and three-bet had zero eligible opportunities. Net and BB/100 had no qualifying reconciled hand results. A zero denominator is unavailable, not 0%. |
| Presentation | The legal data pipeline can show the one eligible VPIP observation and explicit coverage. The interface separates technical calculation controls, frequency scores, result sections and drill links. It gives too little help interpreting the sample or getting from the import to supported analysis. |

The report should say **1 voluntary entry in 1 observed opportunity · 7 unqualified · 28 awaiting evidence** and show the hand immediately. A displayed percentage of 100% without that context is misleading. All-time is an appropriate recovery default for undated imports. Finite date windows must disclose excluded undated hands and offer an explicit undated view. A dataset of 38 can support descriptive counts. It cannot establish a stable strategic deviation by itself.

## What the rendered product feels like

| Screen | Observed desktop experience | Product consequence |
| --- | --- | --- |
| Overview | Hero selection is implicit. Up to three rows of controls appear before outcomes. Six cards mix hand ledger, session cash flow, hours and hourly results. Analyze Hand History is absent from the main actions. At 1440 × 900, derivation occupies the space immediately above the chart. | The user sees empty cash-session metrics alongside imported-hand results and has to infer two accounting bases. Playing frequencies and positional outcomes are absent from the first screen. |
| Statistics | The page opens with version IDs, complex filters and calculation status. Sample, qualification and opportunity counts are accurate but the same hierarchy is used for main stats and technical evidence. Some advanced groups sit behind disclosures. | It feels like a verification console. At the demo's automatic USD scope it showed 13 recorded hero hands from a 36-hand mixed fixture. Nothing made the gap from total import count immediately obvious. |
| Hand History | The desktop table already includes hero and board cards, position, stakes, status, sorting, search, tags and an action disclosure. The first column prioritizes timestamp and native identifier. Rows wrap vertically and surface repeated unknown labels. Selecting a hand opens a fresh page. | There is no fast watch-and-sort loop or persistent inspector. Pot size, net BB, showdown and pot type are absent from this primary table. |
| Sessions | The page exposes financial filters, a calendar, and recorded session accounting. The synthetic import had 36 hands and zero sessions. | Imported play has no study-session landing page. A real data integrity distinction appears as an empty feature. |
| Reports and Players | The report catalog links out to positions, the hand matrix, custom reports and diagnostics. Player directory and report headers repeat a separate tab system. | Useful components exist but are two or more navigation decisions away from the main objective. |
| Position and starting hands | Both use analytical filters, derivation status and an independent reporting unit. The matrix offers 169 classes and metric selection, and has a class evidence path. | Rich views are buried and share no persistent scope with the main Statistics experience. |
| Study Diagnostics | Initial view asks for two samples, thresholds, breakdown and comparison mode. It provides saved observations and collections below the form. | A first-time player has to design a study before seeing any useful observations. Sparse cohorts are correctly qualified but the empty path offers little coaching about what can be explored. |
| Replay, calculators, Settings | Replay has filters and a navigable queue. The calculator's feature depth is clear when reached. Settings presents account controls, poker-data management, and backups in different panels. | Tie review and calculators to evidence context, and keep operational controls secondary. |

The existing maritime-dark palette, cards, inline warnings and filters are readable across the tested desktop widths. Many pages use similar weights for major actions and metadata, and filters repeat at large heights. The light theme persisted when opening Hand History. Keyboard focus reached an interactive control after navigation, and visible focus styles are present. Desktop table navigation lacks an integrated row-selection-to-replay keyboard workflow. Preserve the existing mobile logger and compact mobile navigation.

## Functionality and visibility inventory

The exposure and replay paths below were checked against rendered synthetic pages and source. The production 38-hand coverage limitations apply to every downstream report. A route can work while its specific metric is unavailable for this account.

| Capability | Existing backend / query | Where it appears | Product assessment |
| --- | --- | --- | --- |
| Actual financial results and history | Financial repository, hand and session financial RPCs, exact ledger | Overview, Profitability, Sessions | Hand and cash-flow views are distinct today but easily confused. This import supplies no reconciled net in its eight ready rows. |
| BB/100 | Core evidence and financial report grouping | Overview, Statistics, Profitability, player and position reports | Repeated across contexts. Ratio needs explicit eligible hands and blind basis. |
| VPIP, PFR | Core exact evidence and sample report | Statistics, hero profile, position report | Partial import can support positive VPIP. Discovery from Overview is poor. |
| Preflop and blind defense | Core and advanced evidence and drill-down | Statistics advanced sections, player profile, Diagnostics | Supported opportunities exist. The first-use experience hides how to start. |
| Flop, turn, river and showdown | Advanced evidence and contextual filters | Statistics disclosures, profiles, position and diagnostics | Useful when ready. Street and pot-specific cohorts need visible tabs. |
| Position | `study_report`, canonical positions, IP/OOP and multiway context | Reports → Positions | Useful and generally understandable, but detached from broad Statistics. |
| Starting-hand matrix | Study reports and hand drill queries | Reports → Starting Hands | 169 classes and alternate metrics exist. Needs entry from Overview and Statistics and cross-position class detail. |
| Player profiles and comparisons | Player scoring and study repository | Players, Reports → Comparison | Rich but separate from the user's primary self-study flow. Retain per-source distinction and explicit hero identity. |
| Session analysis | Sessions, memberships, financial and comparison RPCs | Sessions, Overview session tabs | Live/recorded sessions work. An imported file does not become a study session. |
| Trends and drawdown | Hand finance time series, UTC-aware scoping | Overview and Profitability | Useful after chronology is available. Undated records need descriptive fallback. |
| All-in adjusted results | Adjustment eligibility/award evidence, variance RPCs | Reports → All-in variance, Overview option, Replay math | History-specific, and appropriately limited. Add actual-vs-adjusted coverage adjacent to the line controls. |
| Advanced filters and custom reports | Allowlisted nested filter evaluator, grouping, comparisons, saved report definitions and CSV | Reports → Advanced Analysis | Meaningful power. Too many controls precede the first result. |
| Study Diagnostics | Cohort and session comparison RPCs, evidence thresholds, figures and drill | Sidebar → Study Diagnostics, report catalog | Methodology exists. Form-first flow offers little study guidance with one file. |
| Hand replay and review queues | Canonical reconstruction, bounded replay queue and return context | Hand History, Replayer, several analytics drill-downs | Reliable building blocks. Preserve exact selection, expose in an inline inspector. |
| Equity | Shared evaluator and browser worker | Calculators, authenticated replay snapshots | Useful study tool, secondary discovery from the selected hand. |
| Pot odds and historical EV | Decision snapshot/replay tools, standalone calculator | Calculators and Replay → Mathematical study | Existing math is useful with assumptions. This does not judge the optimal action. |
| Notes and tags | Revision-linked study operations and archive mapping | Hand detail, Replayer, Advanced Analysis | Present but fragmented. Put context-preserving review actions next to the hand. |
| Study collections | Diagnostics collection and saved-review backend | Study Diagnostics disclosure | Effectively hidden until one expands the form. Add a visible review inbox. |
| Import management | Private Storage, indexed processing, checkpoints, record diagnostics | Import Data, Import History | Operational flow exists. Missing clear import-to-analysis handoff and repair path for historical jobs. |
| Data management | Scoped preview, reset jobs, Storage cleanup, backup/restore | Settings → Manage poker records and backup | Can remain in Settings. Present clear scope and separate originals from analytical records. |

## Competitive patterns worth adopting

- **PokerTracker 4** keeps results, position and sessions close to the statistics entry point. Custom reports are discoverable and a report's matching hands can go directly into replay. Adopt the report-to-hand continuity and consistent controls. [PokerTracker custom reports](https://docs.pokertracker.com/pt4/tutorials/reports-stats-and-filters/creating-my-reports/) · [PokerTracker replay](https://docs.pokertracker.com/pt4/tutorials/hand-analysis-and-tools/replayer/)
- **Hand2Note** lets a player follow a statistic into the observed range, choose a range cell, and open its matching hand list and replayer. Adopt drill-down as the default interaction for rates and hand classes. [Hand2Note interactive statistics](https://hand2note.com/Help/Features/statistics) · [Hand2Note reports](https://hand2note.com/Help/Features/reports)
- **Holdem Manager 3** places configurable hand rows, filtering, tags, multi-selection and replayer controls alongside multiple report views. Adopt dense consistent hand rows and a visibly continuous review selection. [HM3 hand views](https://kb.holdemmanager.com/knowledge-base/article/hand-views) · [HM3 report filters](https://kb.holdemmanager.com/knowledge-base/article/hm3-report-filters)
- **GTO Wizard** shows upload state before the user opens the exact matching hands. Its solver-based judgments rest on a separate validated solution library. PokerIQ can adopt import coverage and study handoff while keeping its own historical figures descriptive. [GTO Wizard upload workflow](https://help.gtowizard.com/how-to-upload-your-hand-histories/) · [GTO Wizard analyzer](https://help.gtowizard.com/how-to-use-the-hand-history-analyzer/)

## Defects in priority order

| Priority | Finding | First testable correction |
| --- | --- | --- |
| P0 | One matching import has 36 partial, two rejected, no dates, and insufficient ready evidence. | Reproduce the actual exporter variants with sanitized fixtures. Preserve unresolved rows and surface specific causes. Provide an authorized resume action for existing imports with null checkpoints. |
| P0 | Import completion and statistical readiness are easily confused. | Independent persisted state for recognized, stored, partially understood, pending, qualified and unavailable. Show excluded counts and provide a working next action. |
| P1 | Session view is empty for an imported file. | Implement an import-scoped study session that uses verified provenance and hand financial results. Optional session grouping only when dates/source allow it. |
| P1 | Filter-heavy pages and route fragmentation interrupt analysis. | Put outcomes and core rates first, use concise shared scope, and preserve drill selection and return context. |
| P1 | Hand list lacks a persistent inspector and research-specific sort/columns. | Compact rows, net BB and pot metadata where defensible, arrow-key selection, and a replay pane. |
| P1 | Diagnostics assumes the user can build cohorts before seeing any observations. | Start with coverage-qualified descriptive study questions and direct hand lists. Offer comparison only where meaningful. |
| P1 | M11 dense evidence and broad reporting can exceed the Free budget. | Validate the compact index and parsing/derivation quota through an end-to-end benchmark before promising capacity. Put safe limits and narrowed date suggestions beside expensive reports. |
| P2 | Repeated tabs, version labels and visual padding consume desktop context. | Standardize table density and number formatting. Move technical labels and tertiary settings out of the first view. |

## M11 status and audit limits

Production has M11 direct uploads, indexed resumable import windows, foreground derivation for new batches, scoped deletion/reset, and stale-draft protection. The production smoke separately proved a 7 MiB transfer with a three-hand synthetic fixture and scoped cleanup. Verified local limits are listed in the [M11 guide](LARGE_IMPORTS.md). A 5,000-hand local input imported without splitting in about 98 seconds. Its core and advanced derivation took 8 minutes 21 seconds. The 6.1 MB backup restored twice at 5,000 hands. The earlier physical sample used approximately **515 MB** for rows and indexes before the compact lookup index. On the 5,000-hand local fixture, Advanced Analysis and Replay each took about **8.2 seconds** for the full page. The same local fixture measured approximately **404 MB** with the compact index, a reduction of **111 MB**. The index change and its derivation-capacity guard remain local. That sample alone is near the 400 MB application watermark before the existing database footprint and operating headroom, so production free-tier support for full 5,000-hand derivation has not been established. The prior release CI run was cancelled after stalling at its database step. Local lint, strict TypeScript, build, database tests and focused browser tests, plus production smoke, were verified separately.

The audit cannot authenticate as the user, identify the literal unsupported lines without accessing originals, establish a source timezone, assign hand cash flows to a real session, or validate a strategic conclusion from this sample. A 50,000-hand parser cap is separate from established hosted capacity. The smallest useful next release is **Import Recovery and First Results**, followed by the desktop screens in the [revamp plan](DESKTOP_REVAMP_PLAN.md).

## M12 follow-up

A second read-only investigation measured field coverage and placed the first unknown line in all 36 production hands after a forced contribution and before the recorded first voluntary action. The real import has not been reprocessed. The scoped implementation and acceptance criteria are recorded in the [M12 recovery guide](IMPORT_RECOVERY.md).
