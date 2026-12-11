# Architecture

Use a TypeScript modular monolith. The FPDB audit found useful semantic references, but its desktop packaging, synchronous database access, and native evaluator make it a poor hosted foundation. An independent domain core keeps the first release deployable on a single Next.js app with Supabase. See the [FPDB audit](FPDB_EVALUATION.md).

| Layer | Choice and rationale |
| --- | --- |
| Web | Next.js App Router, React, strict TypeScript. Server-render authenticated pages and use client components for interactive filters, charts and replay. Build an original interface with Tailwind CSS and selected shadcn/ui components. Recharts renders data already aggregated by the report service. |
| Domain | Framework-free modules for cards, hand validation, ledger/replay, statistics, equity and ICM. Explicit input data, calculation versions and results. Use BigInt for integer units internally and strings in JSON. |
| Application | Ingest, session, reports, and export services orchestrate domain functions and persistence. App Router actions or route handlers authenticate requests and validate typed input. |
| Persistence | Supabase PostgreSQL migrations and SQL reports over domain-derived evidence. Supabase Auth with SSR sessions. Private Storage for original artifacts when enabled, with tenant-scoped paths and verification. |
| Delivery | GitHub Actions for locked installs, type checking, lint, Vitest, database integration, and Playwright. Vercel Node.js functions serve the web app. Use isolated preview and production databases or synthetic-only preview environments. |

## Import and derivation

The browser requests an owner-scoped upload handle for larger permitted files and uploads directly to private storage. Small imports can go through a bounded request. The import service verifies ownership, checksum, declared format, and version. It reads records incrementally, limits upload and record size, and emits sanitized diagnostics with offsets. Vercel documents a default request payload limit of 4.5 MB and an opt-in inbound beta. The design uses neither large route payloads nor long function invocations as a prerequisite. [Vercel Functions limits](https://vercel.com/docs/functions/limitations)

Parser adapters identify supported signatures, split records and emit a canonical draft with issue codes and source spans. The common validator checks observable facts and ledger invariants. The persistence service claims work using bounded batches and a lease or request-scoped transaction. A unique owner/source key and conditional writes make retries and concurrent uploads converge. Insert one canonical revision and dependents transactionally, then checkpoint only completed work. Source artifacts have pending and verified states because object storage and PostgreSQL commit separately. Expire unassociated pending objects using a reversible retry window. Display progress and allow resuming from the last committed record.

Compute v1 evidence synchronously with the revision transaction for bounded work. More expensive equity or rebuild work can use a PostgreSQL task table with idempotency keys, attempt limits and leased claims when measurements justify it. Publish a new active version only after required derivation completes, and have each report use one read snapshot for rows, totals, and drill-down. SQL sums raw counts and eligible totals. Domain functions own the rules that emit evidence. Avoid persistent workers and a second language service until measured workloads justify them.

## Authentication and isolation

SSR routes verify the authenticated identity server-side. Mutations derive owner from authenticated context. Enable RLS on every exposed table and write explicit SELECT, INSERT, UPDATE and DELETE policies. Apply ownership to storage objects and all tenant foreign keys. Treat report views and RPCs as part of the boundary and prefer invoker privileges. Keep service credentials server-only and reserve elevated access for narrow administrative tasks. Redact identifiers and raw hands from telemetry. [Supabase SSR authentication](https://supabase.com/docs/guides/auth/server-side/nextjs) · [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security)

## Computation and cost

Use exact enumeration for bounded card scenarios and deterministic seeded sampling for larger calculator workloads. Run interactive computation in a browser worker with a work budget and cancellation. Use the same pure functions for checked server results. Keep money exact and quantize displayed amounts once. Index owner, timestamps, identities and common dimensions, and paginate detailed results. Benchmark with 10,000 and 100,000 synthetic hands before adopting rollups. Track upload volume, database size, and execution time before choosing paid resources. Require no paid AI APIs. Revisit native or Wasm acceleration only after profiling against a TypeScript baseline.

## Verification

Vitest covers parser goldens, opportunity counts, evaluator vectors, action-state invariants, and seeded reproducibility. Database tests apply migrations to a fresh PostgreSQL/Supabase instance and exercise parallel imports, restart, versioned rebuild, cross-owner RLS, and private storage. Playwright covers sign-in, consent, entry/import, reports, replay, and export/restore using original synthetic fixtures. Pin a single supported Node LTS version when scaffolding and verify it against the selected Next.js, Vercel and test-tool versions. [Next.js installation requirements](https://nextjs.org/docs/app/getting-started/installation)

## Production PWA and offline logging

Vercel serves the App Router application from GitHub `main`. Supabase Auth and Postgres remain authoritative, with RLS and private Storage under the authenticated owner. Preview deployments keep their existing isolated configuration. The release health endpoint exposes application version and deployment SHA without querying the database.

The same-origin service worker precaches the marked public offline shell and the static resources it requires. Cache keys include the deployment version, and an update waits for views controlled by the previous worker to close. Authenticated routes, signed URLs, archives and API responses are outside the cache allowlist. The logger shares the existing canonical completed-hand form and routes. Normal online authentication remains required for server writes.

Offline preparation records cash session defaults in an IndexedDB envelope encrypted with an account-scoped AES-GCM key derived from a separate passphrase using PBKDF2. Each authenticated owner can prepare a vault. Sign-out locks it. Each draft carries a stable hand identifier and request identifier. Synchronization checks the current authenticated owner and uses the existing transactional live-hand write and captured session version. A second submission of a confirmed request is idempotent. The app surfaces authorization errors, failures and conflicts and retains the draft for review. It does not queue revisions to server hands or perform offline reporting. See the [operating guide](GETTING_STARTED.md#log-while-temporarily-disconnected).
