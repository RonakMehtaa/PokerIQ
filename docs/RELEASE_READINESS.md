# PokerIQ 1.0.0 release readiness

**Decision** — Private, invite-only cash release subject to production smoke and iPhone acceptance. Physical iPhone Home Screen behavior and delivery to an external recovery mailbox require separate verification. Public registration remains disabled.

Production runs on [PokerIQ](https://pokeriq-jet.vercel.app). The immutable application commit is the `commit` in the [release health response](https://pokeriq-jet.vercel.app/api/health). Confirm this value against the release commit and GitHub Actions before relying on the alias. The preceding M9.2 commit `f47cee0e797610926b5f053422cf546d557cc460` was present on GitHub and its CI passed before M10 started. No M10 schema migration is required. The latest required production migration is `20261210070000`.

## Feature verification matrix

All rows are implemented. The local column lists tests and the behaviors they cover. CI runs Chromium, unit and database tests against disposable local Supabase. WebKit uses a separate local run. Production checks should use two disposable, synthetic accounts. The production column describes the scope of the targeted rollout smoke, with broader checks remaining local.

| Area | Local regression and CI coverage | Production smoke scope | Limitations or gates |
| --- | --- | --- | --- |
| Authentication and account access | `authentication.spec.ts`, callback and redirect units, anonymous route restrictions | Sign-in, protected routes, invite-only registration | External email and physical device acceptance |
| Import and import history | `hand-imports.spec.ts`, native and synthetic parser units, pgTAP ingestion | Import, derivation, exact-byte owner retrieval | UTF-8 text and supported NLHE only |
| Duplicates, interruptions and conflicts | Checkpoint resume, concurrent duplicate, alternate revision and exact minor-unit tests | Repeat identical synthetic upload | Conflicting evidence requires user resolution |
| Live session and logger | `live-poker.spec.ts`, `pwa.spec.ts`, live SQL and validation | Start, record, reload, edit, delete, end | Completed hands in permitted contexts |
| Builder, library, revisions and deletion | `hand-library.spec.ts`, pagination, review and edit/delete SQL | Open library, verify live changes after reload | Partial evidence remains labeled |
| Core and advanced statistics | `statistics.spec.ts`, metric tests, exact drill-down and pending evidence | Derive a fixture and inspect historical evidence | Qualified opportunities define denominators |
| Player profiles, position and heatmaps | `study-reports.spec.ts`, cross-report pgTAP | Account-scoped data routes | Cards or positions can be unknown |
| Dashboard and session financial reports | `finance.spec.ts`, financial SQL and reconciliation | Real Overview and independently settled synthetic session | Cash flow, observed hands and chip units shown separately |
| Replayer, historical visibility and queues | `replay.spec.ts`, playback/evidence units, diagnostics round-trip | Diagnostic supporting hand and return to report | Unknown actions and cards remain unknown |
| Equity, pot odds and EV | `equity.spec.ts`, exhaustive five-card frequencies, decision-math units | Public calculator and historical route | Scenario assumptions and observed cards determine coverage |
| All-in adjustments | `variance.spec.ts`, settlement, signed evidence and archive pgTAP | Derived evidence only where fixture qualifies | Actual results remain separate |
| Advanced Analysis, saved reports and CSV | `analysis.spec.ts`, bounded filters and CSV sanitization | Matching one-hand fixture | Query and export limits apply |
| Study Diagnostics and collections | `diagnostics.spec.ts`, evidence and statistical uncertainty units | Overlapping cohorts, supporting hand, private review and restored collection | Sparse and selective data remains descriptive |
| Portable backup and restore | `archives.spec.ts`, schema, limits, checksums, resume, repeated restore and isolation tests | Isolated account A to B with original and historical study evidence | 40 MiB ZIP, 96 MiB expanded, 250,000 records |
| PWA and offline recovery | Chromium and WebKit shell, cache allowlist, durable reload, reauthentication and conflict | Public assets, worker registration and cache allowlist | Device can evict data, foreground sync, cash only |

## Local checks

Lint, strict TypeScript, Prettier and the production build passed. Vitest passed 151 tests, including the exhaustive 2,598,960 five-card combinations. The synthetic 60-hand import processed 40,910 bytes in 1.76 s. Browser tests measured 27 taps and roughly 1.8–2.7 s of automated interaction for the three-street logger scenario, from the open form to the next hand. The raise, re-raise and incremental CAD 25 call took 5 taps. Other mobile cases cover incomplete entry and correction, deletion with independent financial totals, and draft recovery. Browser timings do not represent human input time.

## Data integrity and security

- Local pgTAP passed 289 assertions across 13 files. Catalog checks cover tenant RLS, invoker views, anonymous access to security-definer functions, and private buckets. Feature suites exercise tenant-safe references and cross-owner record, revision, note, report and Storage access.
- Production inventory at the start of M10 had 39 RLS tables, 13 invoker views, two private buckets and zero anonymous grants on security-definer RPCs. Service credentials are restricted to isolated test provisioning and cleanup. Application requests and sync use the signed-in user's session.
- Production adds same-origin restrictions, denial of framing, MIME-sniffing protection and CSP. Next.js hydration uses inline scripts. Production policy excludes `unsafe-eval`. Restrict both application and database access by owner. Runtime dependency audit reported zero production vulnerabilities.
- Cache Storage receives the marked public offline shell, bundled static assets and install icons. The account vault uses AES-GCM and a separate passphrase. It holds up to 24 queued hands, does not retain authentication tokens and only submits while the foreground logger is open. Sign-out locks vaults. A stale or closed session retains the draft for review and export. Account copies and backups stay private. The browser is allowed to evict local data.

## Performance and free-tier envelope

Local CPU extraction measured **2.16 s for 10,000 hands** and **21.05 s for 100,000 hands** with an expanded synthetic evidence workload. These are in-memory extraction measurements. A separate 10,000-hand database fixture seeded 570,000 evidence rows across three synthetic actors. Its initial local diagnostic comparison over two 50-day windows took **5.50 s**, with a **1.87 s** supporting queue query. Full-browser fixtures exercise smaller interactive workflows. Treat timings as spot measurements on synthetic workloads. They do not establish 100,000-hand hosted request latency.

Production pre-release Vercel measurements over 30 days were 5,887 function invocations, 4,140 CDN requests, 0.044 h active CPU and 0.024 GB origin transfer. Supabase had approximately 16 MB of database footprint and no objects in the two application buckets at audit time. Hosted Supabase egress and build totals were unavailable through the inspected environment. Current usage and quotas are separate. The documented Supabase free allowances include 500 MB database, 1 GB file storage and 50,000 MAU. Vercel Hobby includes 1 million invocations, 4 hours active CPU and 10 GB origin transfer. The configured private workflow uses no paid services. [Supabase pricing](https://supabase.com/pricing) · [Vercel Hobby](https://vercel.com/docs/plans/hobby)

Use bounded imports and derivation batches. A four-file upload allows 4 MiB total, 1 MiB and 100 hands per file. Original artifacts, repeated archive transfers and per-opportunity evidence are the main capacity drivers. Backup caps can be reached before provider storage limits. At higher volumes, check database growth and test a complete recoverable archive before treating a dataset as within the operating envelope. Scheduled cleanup and background processing are deferred. See [import limits](HAND_HISTORY.md) and [archive limits](PORTABLE_ARCHIVE.md).

## Reconciliation and recovery

The database fixture verifies CAD 300 buy-ins, CAD 420 cash-out, CAD 10 expenses and four hours, producing CAD 120 before expenses, CAD 110 after expenses and CAD 27.50/hour. Browser regression exercises the separate CAD 65 recorded-hand result and verifies edits and deletion leave session accounting intact. Core rate and historical sample tests include exact opportunity counts, selective-evidence labels, and evidence regeneration after restore.

To recover, provision the destination account, open Settings, validate the original portable ZIP, review the preview and confirm restore. Re-run Statistics to rebuild evidence. Repeated import uses archive and record fingerprints. Leave the source and ZIP in place until the destination reconciles. For application rollback, promote the preceding compatible Vercel deployment. Database changes are forward-only unless a separately reviewed recovery plan says otherwise. [Portable backup and restore](PORTABLE_ARCHIVE.md) · [Deployment and rollback](../README.md#roll-back-production)

## Open acceptance and deferred scope

- **P1** — Complete an iPhone Home Screen acceptance pass. Simulated touch and WebKit validate the covered interactions, while the real Safari keyboard, system chrome and storage retention depend on the device.
- **P1 if self-service is required** — Configure and verify custom SMTP. Local tests verify password recovery. Hosted default email delivery to an arbitrary user mailbox remains unverified. [Supabase Auth SMTP](https://supabase.com/docs/guides/auth/auth-smtp)
- **P2** — Offline analytics, offline revisions of already-synchronized hands, and recovery upload beyond the portable archive caps remain deferred. Tournament ICM and advanced ROI, additional variants or adapters, real-time assistance and major new study features are outside the initial cash release.

The [manual acceptance checklist](MANUAL_ACCEPTANCE.md) covers only checks that require a real device or mailbox.
