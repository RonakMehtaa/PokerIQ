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
| P0 | Application foundation follow-up | Apply RLS to the hand library and private storage policies when those features are introduced. Verify access using separate accounts. |
| P0 | Hand library | R01–R03. Implement the canonical ledger, synthetic interchange parser, and independently implemented PokerCraft text adapter under the documented assumption. Use synthetic PokerCraft-format fixtures for the adapter. Add manual entry, revision and duplicate workflows, and session membership. Verify partials, conflicts, exact money, conservation, repeat and concurrent ingestion. |
| P0 | First study release | R04–R10 and the core R12/R13 flows. Ship profile, position, sessions, cash and tournament-chip charts, and event replay. Validate hand-to-report drill-down and synthetic golden fixtures. Include a first archive export and restore before relying on the app for unique user data. |
| P1 | Calculators and richer analyses | Finish R12–R16. Build on the M5 study reports with known-card equity, pot odds, and scoped all-in adjustment. Verify independent rankings, tied equity, reproducible sampling and coverage. |
| P1 | Tournament financials and ICM | R17–R18. Ship event/entry accounting, results, ROI/ITM, and a bounded ICM calculator. Validate fees, reentries, refunds, independent currency totals and total prize equity. |
| P2 | Extended study and recovery | R19–R22. Add versioned notes, self-study flags, custom reports, and complete CSV/archive workflows. Check confidence and support diagnostics, report snapshot consistency, repeated restore and deletion. |
| Deferred | Additional variants and import adapters | Evaluate each source under current terms before adoption. Expand multiway settlement, side pots and multi-runout adjusted calculations only with original regression cases and enough evidence to reconcile each pot. |

Prioritize one end-to-end completed-hand workflow over breadth. Performance work follows benchmark data. The first study release depends on access isolation, provenance, repeatable derivation, and a verified recovery path.
