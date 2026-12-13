# Large imports and account data management

## Import completed histories

Open **Import Data**, select your own authorized completed NLHE histories, and confirm the attestation. Use supported PokerCraft or PokerIQ text. Select an existing input file wherever possible. The importer assigns private content-addressed objects and keeps the exact text bytes. For ZIP input, it preserves each original text member. Use Settings for PokerIQ backup archives. The platform constraints continue to apply. [Supported histories](HAND_HISTORY.md) · [Platform constraints](PLATFORM_COMPLIANCE.md)

| Limit | Application maximum |
| --- | ---: |
| Text or ZIP input file | 12 MiB |
| Records in one text file | 50,000 |
| Text files in one batch, including ZIP members | 20 |
| Text records across one batch | 100,000 |
| Selected bytes and expanded input batch | 100 MiB each |
| Expanded text from ZIP files per batch | 40 MiB |
| Directory and text entries per ZIP | 60 |

These are processing limits. Available project space, observed action count, derived evidence, and backup capacity determine how much a specific installation can support. ZIP validation checks local and directory headers, relative paths, duplicate paths, entry lengths, compression ratio, checksums, encryption flags, and supported methods. Use a fresh valid export if ZIP validation fails.

Leave **Import Data** open to finish processing. Use **Pause**, then **Resume** in Import History, if you want to stop between database windows. Reselect a missing source file if an upload could not finish. Verified objects can resume without reselecting. Core and advanced evidence run automatically after the canonical import. All-in analysis follows the regular evidence. Already committed hands remain visible while derivation continues. Reports show their evidence coverage.

## Data Management

Open **Settings → Manage poker records**. Prepare and download a portable backup from the adjacent backup section before deleting records you may want to recover. Select a scope, review affected counts, and type the phrase shown. To reset, choose **Reset all poker data**, type **RESET MY POKER DATA**, then click **Reset my poker data**. Reopen Settings and resume if the cleanup is interrupted.

Removing an import batch keeps hands referenced by other retained imports and keeps the source bytes those hands still require. Removing a hand leaves independent session cash accounting in place. Removing a session keeps its hands and removes session links and financial entries. A full reset removes poker records, evidence, reports, and private import and archive objects. Your authentication account, profile and device preferences remain. Offline submissions carry the account generation saved when the device was prepared. A reset rotates it, so older drafts are refused even if their original session is later restored. Review or discard affected drafts separately on each prepared device.

## Processing and capacity

Small and large browser uploads go directly to private Supabase Storage. Files larger than 6 MiB use the provider’s resumable upload protocol. The server verifies the authenticated object’s SHA-256 and size in a streaming pass, records byte boundaries, reads only requested ranges, and advances an owner-scoped checkpoint after each bounded write. Exact same-artifact imports can reuse committed source links. Canonical validators, monetary units, revision rules, and evidence definitions remain the same. Incomplete job state is durable. Processing requires a foreground browser.

Vercel has a default 4.5 MB function payload limit. Supabase Free limits individual objects to 50 MB, includes a 500 MB database, 1 GB file storage and separate cached and uncached egress allowances. The production audit before M11 measured about 17.9 MB for the whole database and 43.5 kB in the two application buckets. The 12 MiB file limit is an application safeguard. The hosted importer also pauses at a configurable database watermark, set to 400 MB by default. [Vercel function limits](https://vercel.com/docs/functions/limitations) · [Supabase file limits](https://supabase.com/docs/guides/storage/uploads/file-limits) · [Supabase price and capacity](https://supabase.com/pricing)

A dense 10,000-hand synthetic dataset with 570,000 evidence rows in M10 measured approximately 136 MB in row payload before indexes. The table below scales that representative workload. Real games can differ in players, streets, eligible evidence and revisions. The object estimate uses the M11 synthetic walk file of 1,583,890 bytes for 5,000 hands and excludes archive objects. Report backups and imported originals separately.

| Hands | Dense database row payload before indexes | Example text originals |
| ---: | ---: | ---: |
| 5,000 | 68 MB | 1.6 MB |
| 10,000 | 136 MB | 3.2 MB |
| 25,000 | 341 MB | 7.9 MB |
| 50,000 | 681 MB | 15.8 MB |
| 100,000 | 1.36 GB | 31.7 MB |
| 250,000 | 3.41 GB | 79.2 MB |

Keep batches small enough to complete and verify a recoverable backup, and reserve room for indexes, larger live formats and revisions. A 50,000-hand file is a parser target and could outgrow a Free database before the job finishes. Large originals have bounded archive recovery via private Storage. The current portable ZIP caps still apply. [Portable archives](PORTABLE_ARCHIVE.md)
