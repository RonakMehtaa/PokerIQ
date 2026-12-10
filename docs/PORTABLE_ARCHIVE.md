# Portable PokerIQ archives

## Create and restore a backup

In **Settings → Data Management**, choose whether to include original import files you are authorized to retain. Select **Prepare backup**, review the record counts, and select **Download backup**. The filename uses the UTC export date. The ZIP is unencrypted and can contain sensitive financial records and poker histories. Keep it in a location you trust. **Download summary** saves the manifest beside it. The CSV links export hand, cash-session, tournament-session, and financial-transaction summaries for inspection.

To recover data, choose the ZIP under **Restore a backup**, select **Validate archive**, review the counts and possible conflicts, and select **Confirm restore**. If interrupted, select the job from **Recent restores** and resume it. Restore adds records and leaves existing conflicting records in place. Review the skipped-record report. An older backup restored into an empty account recovers the state included at export time. Later activity is outside that backup.

After restoring, open **Statistics** and run **Calculate next batch** and **Calculate advanced batch** until the applicable pending counts are clear. Derived statistics were excluded from the backup. An active live session retains the same study-query holdout after restore. Selective and incomplete observations retain their original coverage.

## File format v1

A standard, unencrypted ZIP contains UTF-8 `manifest.json`, one UTF-8 newline-delimited JSON file per category under `data/<category>.ndjson`, and any authorized original bytes under `artifacts/<sha256>.txt`. Each data file has one object per line. Empty tables have zero-byte files. `manifest.json` includes the format and schema versions, application version, UTC export time, category counts, byte lengths and SHA-256 digests for every other entry, original-artifact digests, compatibility and omissions. A checksum detects corruption and does not authenticate the author of an archive.

Each row contains a portable ID and the declared columns in [the v1 schema](../src/application/poker/archive/schema.ts). IDs and references are local to the archive. Exact money and chip columns use decimal strings in their recorded minor units or chips. Financial settings retain their original decimal input strings and scale. JSON null denotes an unknown or absent value. Timestamps remain UTC instants, and separate source timezone fields survive. Original files retain their original encoding.

The categories cover imported, manual and live hands, complete and partial revisions, active pointers, seats, cards, actions, pots, awards, observations, memberships, sessions, tournaments, entries, financial settings, player source identities, hero mappings, note tags, conflict decisions, reports, and import provenance and diagnostics. The device theme is an optional restore preference. Authentication, account permissions, secrets, device drafts, deletion history, and derived metric or generated-note evidence are excluded. Canonical hands removed before export are absent. When a source file also contains deleted records, its original bytes and deleted-record observations are omitted while the fingerprint and remaining provenance stay available. A restored metadata-only original can be reattached by supplying its exact bytes through normal import.

## Consistency and merge

A single PostgreSQL STABLE call reads all owner-scoped tables and immutable original-file pointers using one statement snapshot. The exporter validates the relationship graph, uses the shared canonical validator for restored hand revisions, and verifies original bytes against their stored digests. A missing or changed original stops that export. Retrying without originals retains metadata.

Restore remaps IDs and references to the authenticated destination. Logical matching uses source namespace and native or idempotency identities for hands, exact source-record fingerprints where relevant, namespace and source identifiers for players, artifact digests, session identity, and tournament entry number within the tournament/player pair. Same-archive retries also use stable destination IDs. Existing conflicting revisions, sessions, notes, and financial records remain in place. Destination hand-deletion fingerprints block resurrection from older backups. An already active session can block restoring a second active session and its dependent hands. Reported candidate counts are a preview, and the merge rechecks current records when applying each chunk.

Validation stages only private job records. Confirmed restore applies bounded chunks in dependency order. A new hand, all of its revisions and evidence, and any original live coverage commit together. Each committed cursor is durable. Retrying a previously committed cursor returns current progress. SQL checks, owner-scoped references, and conflict reports protect existing records. A skipped hand may also leave its dependent records unresolved. The report includes aggregate counts and up to 100 skipped-record details.

## Limits and private storage

The compressed limit is 40 MiB, the expanded limit is 96 MiB, and the maximums are 2,048 ZIP entries and 250,000 records. Original files are limited to 1 MiB each. Large ZIPs go between the browser and private Supabase Storage through scoped signed URLs. Downloads expire after 15 minutes. A successful restore removes the uploaded ZIP. At the next export or upload, the app removes up to 25 eligible temporary objects from the first 100, with age thresholds of 24 hours for prepared exports and seven days for uploads. New restore jobs also expire stale staging records after seven days. There is no scheduled cleanup worker.

The validator checks expected paths, duplicate ZIP entries, decompression size and ratio, checksums, known schema, required relationships, exact amounts, unsafe JSON keys, and canonical hand shape. It never extracts entries onto the filesystem. The browser passes a File directly for upload and downloads the ZIP through the browser's normal download path. Server-side validation and compression use bounded memory. Source originals are optional and can dominate size or transfer time. Exports beyond the caps need a future multi-archive format.

The transactional SQL operations derive the owner from authenticated context and use fixed relation and column allowlists. Private storage and job RLS isolate users. CSV neutralizes spreadsheet expressions and labels currency, scale, and tournament units.

## Local 10,000-hand benchmark

The original synthetic workload used complete heads-up hands with two known cards, four events, two seats and settled pots in two currencies. The archive contained 130,002 records and was 6,327,661 bytes (6.03 MiB). The 96 MiB expanded and 250,000-record limits are independent. Longer hands and original artifacts can reach those limits with fewer hands.

| Operation | Local measurement |
| --- | ---: |
| Database snapshot | 3.81 s |
| Parse snapshot and create ZIP | 1.22 s |
| Validate ZIP, checksums, and hand graph | 0.77 s |
| Stage restore payloads | 2.26 s |
| Apply 126 chunks to an empty destination | 73.52 s |
| Apply the same archive again | 61.90 s |
| Peak Node process memory during the combined benchmark | 554 MiB |

The first restore created 10,000 hands and two player records. The second reported 10,002 duplicates with 10,000 hands still present. The slowest measured restore chunk took about one second. Timings exclude hosted transfer latency and production load. The benchmark scripts use the local database socket and roll back all synthetic data.


Archives written from M7 include revision-linked replay annotations and review status when restoring a new hand graph. Earlier M4.3 archives still restore. Existing duplicate hands retain the destination graph and its stored annotations.
