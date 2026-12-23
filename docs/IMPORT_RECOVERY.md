# M12 import correctness and recovery

## Production evidence from the 38-hand batch

This investigation queried only aggregate stored diagnostics and canonical fields. It did not open the original histories, modify the batch, or attempt recovery on the real account. The parser previously stored 36 partial hands and rejected records 11 and 38. The missing checkpoint explains why the original automatic workflow never reached the remaining 28 core runs. In the eight available runs, VPIP qualified at 1/1, PFR and 3-bet had no eligible observations, and net and BB/100 had no reconciled results.

| Field | Verified in the 36 saved records | Remaining uncertainty |
| --- | --- | --- |
| Table, capacity, button, and stakes | Present in all 36. The generic missing-metadata warning was caused by missing UTC, not by these fields. | Source variants and alias semantics beyond the matched format. |
| Hero, position, cards | All 36 have a hero seat, two known hero cards and a stored position. Only two have any known opponent cards. | How the export labels concealed opponent cards. Opponent cards are unnecessary for preflop eligibility or ledger net. |
| Time | All 36 have local timestamp text and no explicit UTC instant. | The timezone or offset actually used for these text exports. Separate PokerCraft display conventions do not prove the export offset. |
| Forced posts | The 36 saved hands each recorded the two standard blind events. Records 11 and 38 failed at the third event, using the single legacy diagnostic for a duplicate type, reversed order or both blinds on the same seat. | The rejected source text and which condition triggered. A legitimate additional contribution must have a separately supported label and semantics. |
| Action ordering | Each saved hand had four to six unrecognized lines, and the first is byte-anchored immediately after a forced post and before a fold in 29 hands or a raise in seven. The ledger ends exact replay at the first gap. | The syntax of those lines and whether they are concealed deal announcements, unsupported actions or other observations. |
| Wagers and settlement | Thirty had a recorded raise, 34 had a return and all 36 retained unallocated awards in source metadata. No canonical pot awards were committed, and no gross total, rake or fees were parsed. | Whether the existing export reports a settlement line with unsupported fields, omits those breakdowns or uses another convention. The retained awards do not establish an exact result without reliable contributions. |

For a follow-up, the minimum permitted evidence is an independently written schematic of the forced-post sequence in records 11 and 38, the first unrecognized line between a blind and voluntary action, the settlement labels and their order, and any exporter documentation for the timestamp. Replace identifiers, table names, amounts, cards and dates with synthetic values. Keep originals in the owner's private Storage and follow the documented platform constraints. [Platform compliance](PLATFORM_COMPLIANCE.md)

## What was implemented

- Parser 1.1.0 separates timestamp coverage from betting completeness. An otherwise complete undated hand can reconcile and contribute statistics. A missing timestamp, invalid date and missing offset have distinct diagnostics. Recovery can use an explicitly supplied numerical offset for local timestamps only; it preserves the timestamp text and records the offset as a user assertion. Signed offsets in the file always take precedence.
- An explicit concealed-deal notification inside the hole-card section records participation without assigning hero or fabricating cards. A deal with observed cards can identify the hero. Conflicting observed identities require correction in Hand History. Dedicated blind errors distinguish duplicate, shared-seat, ordering and stake disagreements and include the byte anchor when available. The supported blind legality rules stay in the canonical ledger. Missing standard posts and unmodeled dead-blind, straddle or special settlement rules remain conservative.
- Import results show intake counts, distinct current hands, recorded hero and position, UTC and session coverage, core and advanced readiness, an exact net per unit, BB/100, descriptive frequency counts, dated cumulative results, and links to the largest net wins and losses and eligible decisions. Hand History and Statistics expose undated filters. Imported session totals come from reconciled hands, with observed first and last hand times. The app does not derive playing time, buy-ins or payouts from those timestamps.
- On request, session grouping clusters unassigned hands within one import by source namespace, known hero, recorded table or tournament, stakes and unit. A gap over 60 minutes starts a new suggested session. Unknown timestamps or missing identity remain unassigned. Use each hand's Session assignment to move or unassign it. A subsequent grouping request can propose unassigned hands again.
- Recovery previews the affected partial and rejected records from verified private byte ranges and reports parser versions and observed changes. The user can approve a safe revision for one record or all eligible previews. A newer manual correction, different active source, active-revision race or existing incompatible logical hand is kept for review. The source and revision history, notes, tags and existing session assignments are retained. Retrying a saved original/parser version does not duplicate the active hand. Batches retain historical intake counters. First Results reads current revisions.
- Continue Statistics initializes a missing checkpoint. Recheck Calculations can retry failed current-version work and find missing current-version runs when a batch had previously reached ready. The browser advances bounded core, advanced and supported all-in work for the batch and stops requesting further work when closed. Financial and BB/100 evidence use the existing core definition. Neither the core nor the advanced definition was loosened. Their versions remain unchanged.

## Independently counted acceptance input

The original 38-record mixed dataset uses five supported scenarios plus two truncated hands and two deliberately invalid hands. Static values are checked per hand. The main groups are eight six-max raised pots with flop wins after an uncalled return and deductions, eight heads-up walks, eight heads-up four-bet pots, six limped multiway split pots, and four tournament all-in runout hands with separate awards. Two six-max copies stop after the flop deal. Two walks have intentionally invalid forced-bet or call evidence.

| Expected result | Value |
| --- | --- |
| First import | 34 complete, 2 partial, 2 rejected, 36 known heroes and positions, and 34 UTC timestamps |
| Net | USD −31.40 on 30 reconciled cash hands. −1200 chips on four reconciled tournament hands. |
| VPIP, PFR, 3-bet | 28/36, 22/36, 8/8 |
| Flop continuation bet, WTSD, W$SD | 8/8, 10/18, 10/10 |
| Repeat import | 36 duplicate hand links and two rejected records. The active hand count and monetary results stay the same. |

The same synthetic file imported with parser 1.0.0 produced 32 complete, 3 partial and 3 rejected, with 32 reconciled results and cash net USD −37.80. Its rates were VPIP 27/35, PFR 21/35, 3-bet 8/8, WTSD 10/16 and W$SD 10/10. Parser 1.1.0 raised these sample counts by accepting the missing timestamp and separating timezone coverage from hand completeness. The test of a genuine 1.0.0 local import with an offset-free timestamp saved a partial hand. Rechecking the legacy batch generated evidence. The 1.1.0 preview and save then created one complete revision with net +320 USD cents, retained both immutable revisions, regenerated core and advanced evidence, and kept the hand undated. The acceptance set and the legacy test do not establish that the production source has the same cause or grammar.

## PokerCraft cash export support in parser 1.2.0

The parser recognizes cash stakes with a parenthesized ante attached to the big blind. The extended cash summary supplies gross pot and rake. The jackpot deduction is recorded as a fee, and the existing ledger checks that payouts plus deductions conserve the pot. Nonzero Bingo, Fortune or Tax still require supported settlement semantics. The parser keeps local timestamps undated unless the file includes an offset or the owner supplies one during recovery.

Existing partial records can be previewed with the new parser using their saved originals. The same ledger and approval requirements apply. Duplicate standard blinds, unverified missed-blind semantics and unsupported runouts can still require review.

## All-in card reveals and importing a saved file again

Parser 1.3.0 records a show before the remaining board is dealt as a card observation on the current street when an all-in has already been recorded. The existing betting ledger still validates the runout and settlement.

Choosing to upload the same file again reuses its verified private original. PokerIQ skips a record as a duplicate only when it links to an existing active hand. It reparses records without a current hand, including deleted hands and previous rejections. Restored hands have new canonical revisions and retain the earlier source attempts as provenance. A repeat upload after restoration counts the current hands as duplicates. Import counters describe each attempt.

Parser 1.4.0 recognizes a single additional cash-game big-blind-sized post after both standard blinds, provided the standard blind positions are verifiable and the extra post comes from a different seat. The betting ledger credits the extra post as a live wager and verifies the action sequence and settlement. Standard-blind checks and metrics that require standard forced bets still use the regular blinds. Same-seat repeats, incorrectly ordered standard blinds, and ambiguous extra posts continue to require review.

## Recovery on an existing account

1. Open **Import Data → Import history → Details** for the original batch.
2. Select **Continue statistics** to finish missing calculations for what is already saved. Keep Import Data open until processing finishes.
3. Select **Preview affected records**. Enter a UTC offset only if it is independently known for those original dates. Review how many records would improve and which remain unchanged or in conflict.
4. Save the offered recovered revisions, then select **Continue statistics** again. Check the core and advanced coverage in First Results. Use **Browse undated hands** if the local time still has no reliable offset. If preview offers no safe revision, keep the original batch and use the permitted structural information above to investigate. Uploading the same bytes again normally reuses existing records.
5. If dates are available, select **Group dated hands into sessions**. Use **Open session** to review recorded results and change individual hand assignments from Hand History.

At 5,000 synthetic hands the original First Results query crossed the authenticated database timeout. The follow-up uses the existing unique revision/version index for each run lookup and removes JIT overhead from interactive hand-finance reports. Direct SQL checks against that dataset returned in 1.44 to 1.98 seconds after the change. The M11 compact-index migration is independent, locally benchmarked, and deferred. The app retains the existing 12 MiB per text or ZIP file, 50,000 records per text file, 100,000 records per batch, and other batch and hosted capacity limits. [Import limits](LARGE_IMPORTS.md)

[Chromium verification screenshots at 1440 × 900](product-audit/m12/README.md)

### PokerCraft 1.5.0

The parser recognizes the bare cash straddle as a live total, less any live blind already posted by that seat. A missed small blind is dead money. Multiple separate seats can post a live big blind after the two verified standard blind posts. Repeated posts from the same seat and unsupported amounts still require review. Numbered showdown headings and the runout count summary preserve the existing card and award evidence. PokerCraft cashouts stay partial until the cashout settlement is supported. A UTC offset remains unknown when the export omits it.
