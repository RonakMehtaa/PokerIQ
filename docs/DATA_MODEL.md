# Data model

This is the proposed logical PostgreSQL model. Each owned record includes `owner_id`. Internal IDs are UUIDs, tenant parents expose unique `(owner_id, id)` keys, and child references include both columns. Store instants as UTC plus an observed offset or source timezone when known. A missing timestamp remains nullable and is excluded from automatic session suggestions.

| Entity | Fields and relationships |
| --- | --- |
| Import batch | Source type, requested parser version, checkpoint, bounded status totals, timestamps and idempotency key. |
| Source artifact | Batch or manual-entry origin, immutable bytes or owned private object pointer, content hash, safe filename, declared format, provenance attestation, verification state. Artifact hashes are owner-scoped. |
| Source record | Artifact, record range or JSON pointer, raw record hash, parser and version, status, issues and optional resolved hand. Several records can refer to one logical hand. |
| Hand | Stable identity, source namespace and optional native hand ID, active revision, game mode and owner. |
| Hand revision | Monotonic version, provenance and completion status, start time, table capacity, button seat, blind/ante rules, cash unit or chip unit, optional tournament and previous revision. Corrections create a new revision. |
| Participant identity | Owner, origin namespace, stable key and user-facing alias. Hero mappings are explicit. Live aliases avoid unnecessary personal identifiers. |
| Hand seat | Revision, physical seat index, identity, starting stack, dealt-in state, and observed card visibility. Derived position is versioned. |
| Hand event | Revision and strictly increasing sequence, street, event kind, actor/seat where applicable, type-specific amount and optional `raise_to`, board/runout reference, evidence source and span. |
| Observed card | Revision plus seat or board/runout, slot, value, first observation sequence, attribution. Unknown and withheld slots are explicit where distinguishable. A common board prefix can be referenced across runouts. |
| Pot and award | Revision, layer, eligible seats, gross/net amounts and fees when supported, observed awards by seat and runout. Inferred layers are stored as versioned derivation. |
| Session and membership | Owner, hero, mode, origin, unit, timezone, labels, grouping version, explicit hand assignments and manual overrides. A hand belongs to at most one active session for that hero. |
| Tournament and entry | Event identity, structure and known payouts. Entry records capture buy-in, fees, refunds, payouts, bounty receipts, currency, entry order and underlying source. Finish can be unknown. |
| Metric evidence | Revision, seat, metric/version, opportunity key, action sequence or hand-level evidence anchor, eligibility, outcome, exclusion reason and exact amount where relevant. |
| Notes and saved reports | User notes are editable. Generated notes retain rule and version plus evidence keys. Reports store allowlisted dimensions, filters, metrics and versions. |

## Implemented profile foundation

The initial `public.profiles` migration stores an Auth user ID and creation time. The user ID is the owner key and references `auth.users` with cascading deletion. A trigger provisions profiles on account creation, including administrator-provisioned accounts. The migration backfills existing accounts. Authenticated owners can read their own row through row-level security. Profile writes are restricted to the database provisioning path.

## Events and representation

Use explicit events for posts, deals, check, fold, bet, call, raise, card reveal/muck, returns, awards and fees where observed. Monetary events encode the chips or minor units moved by that event. A raise can preserve separately the source’s raise-to amount. Use a per-hand unit and scale with nonnegative event magnitudes. Record credits versus debits through event type. Use PostgreSQL bigint for integer units after range checking, and numeric or rational representations for theoretical results. Convert bigint to decimal strings at JSON boundaries. Scope caches and totals by cash currency or tournament chip unit. Restore validates these values and never treats strings as trusted SQL.

Store incomplete and conflicting evidence with typed issues. Preserve unknown cards, unseen actions, unreported rake, and unknown results as such. Distinguish observations, user assertions, and deterministic derivation. For a complete hand, each actor is eligible to act, points in the ledger reconcile, and net contribution across seats equals awards plus fees when no external credits exist. Exceptional cashout/promo accounting requires explicit modeling. Gaps disable calculations that depend on the missing evidence. Raw source bytes always keep their original encoding.

## Identity, atomicity, and lifecycle

Use a partial unique constraint on owner, source namespace and trusted native hand ID. For artifacts use owner-scoped byte hashes. Without a trusted ID, use an exact record fingerprint for replay-safe ingest with explicit record identity where available. Treat semantic matches as review candidates so identical-looking hands remain distinguishable. Stable identity plus conflicting content creates a review item. Confirmed revisions and repeated import attempts produce one current hand, with multiple provenance links and retained version history. Manual submissions carry a per-owner idempotency key.

Use indexes on owner and occurred time, seat identity and revision, revision and event sequence, and metric/version/evidence keys. Cascade or explicitly purge derived data and storage on authorized deletion. Export artifact/revision IDs, hashes, typed issues, and format versions. Restore generates owner-local identifiers and reapplies the same provenance and validation checks.

## M2.2 canonical schema

The migration implements the tenant-owned graph above. Authentication supplies the owner on inserts through `auth.uid()`. Column grants prevent clients from writing `owner_id`, row-level policies isolate reads and writes, and composite foreign keys isolate references. Trusted native hand IDs and caller-supplied idempotency keys are unique within an owner and source namespace. Content hashes deduplicate artifacts. Record keys deduplicate records within an artifact, and indexed record fingerprints support duplicate review across artifacts. A matching fingerprint alone does not merge two hands.

Hand revisions start as drafts and become immutable on sealing, including their seats, cards, events and pots. The active pointer can reference only a sealed revision of the same hand. Revisions within a hand are numbered and linked to their immediate predecessors. Future ingestion must draft, validate, seal and publish in one transaction and compare the expected active revision to detect concurrent corrections. Corrections append a revision. Deleting an owned hand cascades through its revision graph.

Runout zero represents a single board, a shared board prefix, or an unsplit award. Positive identifiers represent individual runouts. Pot zero is the main pot. The domain validator checks observation references, card slots, exact amounts, and pot reconciliation when all inputs are known. M3.1 adds validation of standard betting legality and side-pot derivation from complete evidence. See the [parser and ledger contract](HAND_HISTORY.md). Analytics calculations belong to a later milestone. Session memberships reference a stable hand, and the future assignment service will check that the active revision matches the session’s currency or tournament.

M2.2 supported immutable private database bytes. M3.2 keeps that backing readable and stores new originals in a private Storage bucket, with a 1 MiB limit per object. Verified artifact pointers and per-batch file checkpoints remain behind PostgreSQL RLS. Source record spans use half-open offsets into those bytes. Read-only exact-value views use invoker privileges and convert bigint columns to decimal strings before JSON transport. Write mappers send decimal strings to bigint columns and omit owner IDs. Browser-facing and persistence code should use these views whenever reading large amounts. Generated Supabase types are based on the local migrated schema. After a schema change, run `supabase migration up --local`, generate with `supabase gen types typescript --local --schema public --output-format text > src/data/supabase/database.types.ts`, and format the generated file with Prettier.

Draft-to-published ingestion and reporting repository contracts are in `src/application/poker`. M3.2 implements the transactional revision writer, exact-value reader, and import workflow. Statistics and report execution remain separate work.

## Live session observations

Live sessions extend the existing sessions and hand membership tables. The live session row holds editable venue, buy-in and result fields, current blinds and table size, elapsed breaks, and an optimistic version. Numeric input remains decimal text in the session settings and is calculated with exact minor units. Cash session net uses recorded cash-out, buy-ins and expenses. Tournament settings separate cash entry economics from chip-level amounts.

Each save atomically seals a manual canonical revision, confirms its session membership and stores the selected live observation under an idempotency key. Revision-specific coverage is either `selective_live_hand` or `partial_live_note`. The complete imported and manually reconstructed cases are identifiable by canonical origin and completion status. A selective observation is never a representative hand sample. Named positions use button-relative slots. Unidentified actors and actions entered on the showdown tab remain in the observation because they have no safe betting event representation. User-reported outcomes, effective stacks, notes and tags remain assertions. The canonical ledger does not infer skipped actions or results.

## Unified hand library

The invoker view reads active revisions under the existing owner policies. It returns exact decimal-text stakes and net values. The query pages on the server, sorts monetary results within their currency or tournament unit, and leaves unreconciled net values unknown. A revision correction never changes recorded source bytes. An approved alternative attaches its own verified source record and records the decision against the stable hand. An editable note row stores notes and tags independently of evidence revisions and overrides the initial quick-log annotation.

Session membership is explicit. A revision and its session must agree on game mode, denomination and tournament identity. A compatible hero requires an explicit hero mapping, with the established live-session hero allowed for a quick note that omitted the hero seat. A new active revision revalidates any current assignment. Removing an assignment does not alter the live session's financial records.

Confirmed hand deletion is permanent for the hand, revisions, note and derived records. Source artifacts and source record diagnostics remain available through import history, with the deleted hand association cleared. A file can contain evidence for other hands and remains private under its existing policies.

## Core metric revisions

Core statistics store one evidence row per metric and identified player in a sealed revision. A calculation-version row fixes the definition, and an owner-scoped revision run records ready or failed status. Evidence rows carry exact integer numerator and denominator inputs, opportunity counts, supporting action sequences, derived position and sample coverage. A single invoker RPC saves one evidence set and marks its revision ready atomically. Successful retries do not duplicate evidence. An edit exposes the new active revision as pending, and deleting a hand removes its evidence.

The Statistics page requests up to eight missing or failed revisions at a time and can resume after closing the browser. Only the active revision at the requested version contributes. Statistics are calculated on demand, with filtered pending and failed counts shown alongside available results. A finalized active-session holdout prevents quick logs from appearing in the study query during play. Player selection requires an owner-scoped player identity and the hero view requires a recorded hero seat.

## Advanced metric evidence

M4.2 adds an independent `advanced-nlhe-1` calculation version using the existing owner-scoped evidence and revision-run tables. The write RPC commits a single sealed revision per transaction. One `advanced_context` row per identified seat carries derived hand dimensions. Decision metrics persist one compact row for each supported street and relative-position combination, including exact counts and supporting action sequences. The query sums decisions and reports distinct qualified player-hands so several decisions do not inflate the hand sample.

Preflop position and hand dimensions scope the population across versions. Street, relative action position and steal opener position scope advanced decision evidence. A context-dependent hand filter matches evaluated context only. Missing context is distinct from a calculated unknown classification. Advanced progress includes unfinished candidates that may match after their context is calculated. Edits and deletions follow the core evidence lifecycle, and the original selective live sampling designation is retained.

## Portable backup and restoration

The v1 archive removes owner IDs from a single consistent snapshot while preserving portable relationships and exact amount strings. The destination derives ownership from Auth and remaps identifiers. Temporary restore jobs use owner-scoped stages and transactional checkpoints. Completed restores discard staging chunks and regenerate evidence from canonical revisions on demand. Deleting a hand retains minimal owner-scoped identity hashes to protect merges from old backups. Source artifacts can retain metadata and content hashes when the bytes were omitted, then regain original bytes through an exact-hash upload. See the [format and recovery guide](PORTABLE_ARCHIVE.md).
