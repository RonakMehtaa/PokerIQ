# Hand history parsing and betting replay

`parseHistory(Uint8Array)` returns ordered records with the matching adapter and version, the original UTF-8 bytes, half-open byte spans, and structured diagnostics. Successful drafts use the existing M2.2 `Hand` shape. Parse IDs identify records and source players inside a batch; future ingestion resolves them to owner-scoped UUIDs. Metadata such as the table name, raw timestamp and aggregate reported settlement travels with the draft. Exact amounts are `bigint` internally and decimal strings in JSON.

Records are valid, partial, invalid, or unsupported. A recognizable bad hand stays in the batch. A missing unit or capacity can prevent canonical conversion while leaving the original record available. Unknown actions cut off exact replay from their source position. Missing timestamps, stacks, awards and cards remain unknown. The parser accepts UTF-8 with an optional BOM and LF, CRLF or CR line endings. Input is limited to 1 MiB and 2,000 records, with per-record limits of 64 KiB, 1,024 lines and 8 KiB per line. An unknown header at the start of input becomes an unsupported record. Inside a recognized record, unrecognized lines remain part of that record.

## PokerIQ interchange v1

Each record starts with a tab-separated header. Use `PokerIQ/1  HAND-ID  NLHE  cash  CURRENCY  SCALE` or `PokerIQ/1  HAND-ID  NLHE  tournament  TOURNAMENT-ID`, where spaces between fields in these examples stand for literal tabs. Every other field separator is also a single tab. Decimal values are in display units for cash and whole chips for tournaments. Field values cannot contain tabs or line breaks. Use `?` for unknown values.

| Record | Fields after the tag |
| --- | --- |
| TABLE | Table name, capacity, button seat |
| TIME | Date and local time with an explicit UTC offset, UTC, GMT or Z |
| STAKES | Small blind, big blind, ante |
| SEAT | Seat number, player identifier, starting stack, dealt-in status (yes/no/?), optional ending stack |
| HERO / HOLE | Player identifier, optional space-separated hole cards |
| POST | Player identifier, forced-bet kind, contribution, all-in status (yes/no/?) |
| ACT | Player identifier, action kind, contribution, raise-to, all-in status (yes/no/?). Check and fold need only the first two fields. |
| RETURN | Player identifier, uncalled amount |
| DEAL | Flop/turn/river in lowercase, runout number, newly dealt cards separated by spaces |
| SHOW / MUCK | Player identifier, optional hole cards |
| POT | Pot index, gross, rake, fees, comma-separated eligible seats or ? |
| AWARD | Player identifier, pot index or ?, runout number, amount |
| RESULT | Total gross pot, total rake, total fees |

Cards use forms such as `As` and `Tc`. Runout zero is the single board or shared prefix, and numbered branches use a single deck. Pot zero is the main pot. See the original synthetic fixtures under `src/application/poker/parsing/fixtures` for complete examples.

## PokerCraft NLHE development adapter

The adapter recognizes the English `Poker Hand #` signature with NLHE cash and tournament headers, seat and button lines, ordinary betting actions, and supported collection and settlement lines. Dollar signs in this grammar denote USD. Euro and pound signs denote EUR and GBP. Unmarked cash stakes without a parseable currency and local timestamps without explicit offsets stay unresolved. Raise-to is stored as an observation. A contribution inferred from the actor's previous commitment appears in the ledger, and the reported raise increment is checked against the previous table wager.

Supported numbered board markers cover the first, second, and third runouts. Text that reports an award without a pot identifier stays unallocated if a single pot cannot be established. A concealed deal announcement in the hole-card section establishes participation without identifying the hero or supplying cards. Repeat summary seat descriptions do not fill in missing actions, cards, or payouts. Locale variants, tournament summaries, cashout/promotion accounting, separate decks for runouts, and special forced-action rules are outside the supported grammar. PokerCraft coverage is based on original synthetic examples. The [platform-use constraints](PLATFORM_COMPLIANCE.md) apply to any future integration.

## Ledger

The shared reducer projects pre-action and post-action balances, calls, minimum full raises, and seat eligibility. It derives positions from the recorded button, confirmed participation and consistent blind posts. When the evidence supports it, it verifies turn and street order, derives pot layers, and computes net from reconciled awards and commitments. Short all-ins leave the full-raise size intact. Reopening is checked against the amount faced since the actor last acted. Straddles and dead blinds limit legality and side-pot conclusions. Exceptional house rules and payout procedures need explicit adapters and tests. See [Poker Tournament Directors Association Rules 43–47](https://www.pokertda.com/view-poker-tda-rules/).

Run the representative six-fixture benchmark with `npm exec -- vitest bench --run src/application/poker/parsing/history.bench.ts`. Each iteration scans and validates 600 cash and tournament hands.

## Transactional import

Import Data accepts UTF-8 hand histories and bounded ZIPs containing supported text histories. See [large-import limits and workflows](LARGE_IMPORTS.md). The parser still applies individual record and line limits. The app stores the source ownership and completed-hand attestation with the artifact. Format checks and scope are described in [platform compliance](PLATFORM_COMPLIANCE.md).

An authenticated upload stages an immutable private object at an owner-specific SHA-256 path. The server verifies the size and checksum over a stream before recording byte checkpoints. Original downloads use an authenticated endpoint that returns a private attachment. Larger originals use a short-lived signed download. The bucket has no public reads or overwrite policy. Uploads interrupted after Storage commit can be reattached by selecting the same local file.

The browser issues bounded processing requests with up to 12 records per request. Each hand uses one invoker transaction to resolve identities, persist evidence, seal the revision, and update the active pointer and batch checkpoint. No worker continues after the browser stops making requests. Resume reloads verified bytes and starts at the saved offset. The recent history view shows 20 batches and up to 20 diagnostic entries per affected record.

File SHA-256 is owner-scoped. Native hand IDs deduplicate within an owner and source namespace, with exact record fingerprints used when an ID is unavailable. Matching record bytes are duplicates. A native ID with different record bytes retains the active revision and adds a source record and conflict diagnostic. Exact byte differences such as changed line endings can therefore produce reviewable conflicts. A canonical partial is imported with a partial status. Records lacking required canonical metadata remain in provenance with diagnostics. The original settlement metadata retains unallocated awards even when the ledger cannot assign them to pots.

Private Storage and database quotas still apply. Uploaded originals use Supabase Storage, and the browser sends each file separately below Vercel’s default per-request limit. [Vercel Functions limits](https://vercel.com/docs/functions/limitations)

## Live quick logging

Open **Live Poker** from the sidebar or mobile header. Start or resume one live cash or tournament session and record completed hands. The logger uses the session's current table size, stakes and ante. Blind and table changes apply to subsequent hands. Edits retain the original hand time and defaults. The details section holds optional stack and net amounts, notes and tags. **Save hand and start next** resets the hand form. **Save incomplete hand** marks the entry as a partial live note.

An unfinished draft is stored locally under the signed-in account and session on this browser. Refresh or temporary navigation preserves it. A save with an interrupted response can be retried with the same key. Sign-out clears locally stored drafts. Drafts stay on this device and saving requires connectivity. Use the live workspace for completed-hand capture only, subject to venue rules.

## Hand library and detailed reconstruction

**Hand History** opens the unified library. Search and filters are reflected in the URL. The library requests 24 results at a time, with date, game, origin, stakes, currency, session, tournament, position, card shape, net, completion and tag filters. Date bounds use UTC. Stake filters use integer minor units or chips. Session and tournament pickers show up to 100 available options. Some imported rows have an unknown list net because an exact result requires replay of raise-to amounts. The detail view can show a reconciled ledger result when evidence supports it.

The detailed builder uses observed seats, cards, streets and awards. It accepts incomplete reconstructions and previews defensible ledger state. Occupied seats and known actions should be entered explicitly for a complete reconstruction. Draft recovery is local to the account, browser and current revision. Changes made to a previously opened revision are rejected when another edit supersedes it.

To review a conflict, open its source comparison from the hand detail. Keep the active revision, leave the conflict unresolved, or accept a complete alternative verified against its original parser version and content hash. Notes and tags, including **Review later**, can be edited separately.

### Quick action entry

Select an actor and street. Fold and Check add directly to the current timeline. A preset amount adds the chosen action in one tap. For custom amounts, select **Custom amount**, enter the value, and select **Add action**. **Raise to** records the resulting street total, while **Call** records the additional amount paid. The logger suggests the other actor for two-player reconstruction and only suggests a call amount when recorded raise-to totals establish a difference. Use **Call amount** to override a suggestion or leave the amount unknown.

Use **Save entire hand** to publish the draft or **Save hand and start next** to publish and clear the logger. Unadded actions trigger a warning. A hand-local opponent label creates neither a player identity nor an inferred fold. **Hand actions** in a session or the library provides edit, details, and confirmed permanent deletion. Hand detail also retains its confirmed deletion control. Deletion invalidates hand-based statistics without changing session financial records.

## Recover an existing import

See [import correctness and recovery](IMPORT_RECOVERY.md) for legacy calculation recovery, explicit timestamp offsets, revision-safe reparsing and grouping dated hands.
