# Development roadmap

| Priority | Milestone | Deliverables and exit criteria |
| --- | --- | --- |
| P0 | Research and setup | Complete the source audit and planning documents. Record connected GitHub access and establish terminal authentication before a terminal push. Record approved data sources and the independent implementation decision. |
| P0 | M1.1 Application skeleton · Complete | Node and dependencies are pinned. The Next.js workspace has grouped navigation, 11 routes, dark and light themes, a filterable synthetic analytics dashboard, and CI with unit and browser checks. |
| P0 | M1.2 Vercel deployment · Complete | The synthetic-only Next.js app runs on Vercel Hobby. GitHub `main` drives production, and other branches and eligible pull requests use protected previews. Setup, environment variables, Hobby limits, and rollback are documented in the [deployment guide](../README.md#vercel-deployment). Production is at [pokeriq-jet.vercel.app](https://pokeriq-jet.vercel.app). |
| P0 | M2.1 Supabase and authentication foundation | Configure Supabase Free and App Router SSR authentication. Add private registration controls, a single owner-scoped profile migration, and local and CI isolation tests. |
| P0 | M2.2 Canonical poker foundation | Tenant-isolated hand, provenance, session, tournament, and analytics schema. Pure TypeScript validation, exact decimal-string mappings, and local database tests. |
| M3.1 | Hand history parser and validation | Versioned synthetic and PokerCraft-format NLHE adapters, bounded record extraction, exact betting replay, and synthetic regression coverage. |
| M3.2 | Hand history import and persistence | Private originals, per-hand transactional ingestion, duplicate and conflict diagnostics, resumable import workspace, and history. |
| M3.3 | Live Poker | Mobile session controls, partial hand logging, immutable edits and on-device draft recovery. |
| M3.4 | Unified hand library and detailed builder | Browse and filter active hands, reconstruct completed hands, review immutable revisions and resolve import conflicts. |
| M3.5 | Quick logger usability and hand deletion | Consecutive street actions, exact recorded-call suggestions, explicit hand saving, and permanent deletion from session and library lists. |
| M4.1 | Versioned core statistics · Complete | Derive exact preflop, postflop, and financial evidence. Backfill by active revision and verify through a post-session Statistics page. |
| M4.2 | Advanced poker statistics · Complete | Independent advanced evidence and backfill, advanced preflop and postflop rates, award-based showdown metrics, contextual filters, and the 169-class starting-hand dimension. The Statistics verification page shows exclusions and drills into source decisions. |
| M4.3 | Portable backup and restore · Complete | Versioned account ZIPs, private resumable restore, non-destructive deduplication, CSV exports, and cross-account round-trip recovery. |
| M5 | Historical study reports · Complete | Searchable player directory, hero and opponent profiles, two-opponent comparison, positional reports, and the 169-class starting-hand matrix with hand evidence. |
| M6 | Financial dashboard and session reports · Complete | Real authenticated Overview, separate live and hand profitability, session history and comparison, calendar, drawdown, filtered CSV and reconciliation coverage. |
| M7 | Interactive replay and study · Complete | Exact canonical replay, responsive table, historical visibility, filtered queues, revision notes and review state, and portable backups. |
| M8.1 | Hold’em evaluation and equity · Complete | Exact and simulated known-card and weighted-range showdown equity, browser worker, and owner-checked historical replay snapshots. |
| M8.2 | Historical pot odds, EV and all-in variance · Complete | Capped calls, contestable pots, opponent-specific SPR, explicit EV scenarios, verified locks, signed evidence, resumable derivation and adjusted reporting. |
| M9.1 | Advanced Analysis · Complete | Completed-hand explorer, bounded nested filters and action sequences, grouped reports, cohort comparisons, saved configurations, replay and CSV drill-down. |
| M9.2 | Study Diagnostics · Complete | Evidence-qualified historical comparisons, session uncertainty, financial and data quality diagnostics, review collections, and replay drill-down. |
| M10 | Production readiness and PWA | Installable app, account-scoped offline logger, mobile and release audit. See [release readiness](RELEASE_READINESS.md) for verification and remaining acceptance. |
| M11 | Large-volume historical imports | Direct uploads, bounded processing, derivation, recovery, and account data management. See [large-import limits and workflows](LARGE_IMPORTS.md). |
| M12.0–M12.1 | Parser correctness, import recovery and first results | Timestamp coverage, evidence-qualified results, versioned recovery, session grouping and synthetic end-to-end verification. Compatibility for the production export remains under investigation. See [M12 recovery](IMPORT_RECOVERY.md). |
| M12.2 | Desktop Overview and My Statistics | Shared analytical scope, cumulative results, evidence-linked statistics, and local desktop performance measurements. [Desktop analytical workspace](ANALYTICAL_WORKSPACE.md) |
| M12.2.1 | Overview winnings and recovery | Hand-count graph, reconciled positional cash totals, and a direct import recovery path. PokerCraft settlement recovery remains dependent on the affected source syntax. [Overview verification](product-audit/m12-2-1/README.md) |
| M12.3 | My Statistics usability and analytical value | Summary, grouped preflop and street-specific analysis, weighted position reports, showdown coverage, and starting-hand evidence. [My Statistics audit](product-audit/m12-3/README.md) |
| M12.4 | Actionable historical Leak Analysis | Evidence-backed review questions, calculation coverage, scoped supporting hands and a saved study queue. [Leak Analysis audit](product-audit/m12-4/README.md) |
| M12.5 | Historical Player Analysis | Searchable rates and scope, player profiles and comparison, historical encounters, and observed revealed-card evidence. [Player Analysis audit](product-audit/m12-5/README.md) |
| M12.6 | Advanced analytical reporting and common historical report templates | Ready-made profitability, preflop and postflop reports, shared scope, saved configurations and supporting hands. [Historical report audit](product-audit/m12-6/README.md) |
| M12.7 | Universal scope and historical comparisons | Shared calendar and session selections, session performance, context-aware cohort comparisons, and historical trends. [Scope and comparison contract](SESSION_ANALYSIS.md) |
| M12.7.1 | Live Poker mobile logging | Quick Log and Detailed Log, compact cash controls, faster card and street entry, and draft and retry verification. [Mobile logging audit](product-audit/m12-7-1/README.md) |
| M13.0 | Shared analytical intelligence and Game Assessment | Versioned cross-metric findings, historical comparisons and evidence-linked summaries in My Statistics. [Assessment contract](GAME_ASSESSMENT.md) |
| M13.1 | Automated My Game Assessment | Strengths, recurring patterns, financial contributors and prioritized potential weaknesses for completed play. |
| M13.2 | AI-assisted historical hand review MVP | Scoped hand assessment, verified decision math, private guided follow-ups and an opt-in synthetic Gemini demo. [Historical hand review](HISTORICAL_HAND_REVIEW.md) |
| Follow-up | Historical Player Assessment | Contextual tendencies and qualified weakness hypotheses for off-table study. |
| M13.3 | Owner-local observed player population | Compare contextual micro-stakes observations with sample and identity limitations visible. |
| M13.4 | Progress tracking and comparative intelligence | Summarize sustained changes and financial performance across eligible historical windows. |
| M13.5 | Cross-page summaries and performance optimization | Consistent summaries and scoped latency improvements. |
| Optional | Strategic benchmarks and AI explanations | Consider restricted validated references and verified-evidence explanations after the deterministic workflow. Full GTO solver integration is deferred. |
| Deferred | Advanced hand-review workflow | Persistent inspectors, solver-backed advice and broader replay redesign are deferred. |
| P1 | Tournament financials and ICM | R17–R18. Ship event/entry accounting, results, ROI/ITM, and a bounded ICM calculator. Validate fees, reentries, refunds, independent currency totals and total prize equity. |
| Deferred | Additional variants and import adapters | Evaluate each source under current terms before adoption. Expand multiway settlement, side pots and multi-runout adjusted calculations only with original regression cases and enough evidence to reconcile each pot. |

Prioritize one end-to-end completed-hand workflow over breadth. Performance work follows benchmark data. The first study release depends on access isolation, provenance, repeatable derivation, and a verified recovery path.
