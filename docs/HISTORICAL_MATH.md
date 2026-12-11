# Historical decisions and all-in variance

PokerIQ projects the existing canonical ledger immediately **before** the selected recorded decision. Hole cards follow Replay's visibility mode and community cards always follow the recorded checkpoint. A known dead card may be entered explicitly in the equity calculator. Future runout cards and folded opponents' pockets do not become automatic blockers.

## Pot odds, SPR, and expected value

- **Pot odds.** Required equity is the actual capped call divided by the pot the player can contest after that call. Each recorded contributor, including folded seats, contributes only up to the caller's total contribution after calling. The observed amount facing the player and the capped legal call remain separately visible. A free decision has zero required equity when the contestable pot is positive.
- **SPR.** At a decision, divide each opponent-specific effective remaining stack by the contestable pot before the call. At a street opening, use the shared board-deal checkpoint before the first wager and cap the pot by the hero's potential remaining contribution. Zero pots and unavailable stacks produce an unavailable ratio.
- **Call EV.** Incremental showdown EV equals fractional pot share times the distributable pot after calling, less the current call. Earlier contributions are sunk and fold EV is zero at this decision point. A nonterminal calculation assumes no future betting. A single share cannot value several nested pots with different eligible contenders. Recorded deductions can be applied explicitly as hindsight when the selected recorded terminal call matches the final single-pot ledger. The standalone scenario tool offers up to 12 distinct outcome branches whose explicit exact probabilities must add to 100%.

## Eligible all-in adjustments

`all-in-nlhe-1` covers complete NLHE cash hands with one reconciled contested pot, one fully recorded board, complete contender pockets, known deductions, and a verified pre-river betting lock. The lock is the earliest action after which the final contenders are established and at most one can still act, that player has no outstanding decision, and any unmatched amount can be returned. A first all-in can precede the lock. A completed river, uncertain eligibility, missing pockets, incomplete runouts, unresolved side pots, unknown deductions, unsupported cash-outs, insurance, or promotional awards produce explicit exclusions or unavailable evidence.

Expected award is the contender's fractional equity at the lock times the distributable pot after deductions. The adjustment subtracts the observed award. Adjusted net adds that difference to actual reconciled net. Database evidence stores fractional equity, input fingerprint, lock, engine, definition, method, outcomes, seed, sample count, and uncertainty. Where exact enumeration fits the M8.1 budget, the engine uses it. Otherwise it simulates 100,000 known-card deals using a seed derived from the calculation inputs. Every player's standard error must be at most 0.2 percentage points.

Expected award allocations retain six fractional decimal places of a minor unit. Largest-remainder allocation across contenders preserves the distributable pot exactly at this precision. Seats only break equal residuals for this sub-minor allocation. Reports sum stored integers before rounding visible currency. The actual and adjusted charts share a reconciled sample. Pending and excluded hands keep their actual net in the adjusted series, and the difference series sums only the covered runout adjustment. Session cash flow remains independent.

## Persistence and backfill

Reports read owner-scoped current revisions and existing core net evidence. A report can identify pending and failed work without recalculating it. Open **All-in variance** to process or retry bounded batches. Each request attempts up to four candidate hands with an eight-second application deadline before starting the next hand. Work is durable per revision and version. Pausing stops further requests. An in-flight request may finish.

Only the application server derives and signs authoritative results. Supabase checks the signature, the authenticated owner, and the current revision before storing it. Client roles can read their own evidence through RLS. The production signer is scoped to the Supabase production database and the Vercel production environment. Local developers can provision a distinct random 64-character hex key in `poker_private.adjustment_signer` and set the matching server-only `POKERIQ_ADJUSTMENT_SIGNING_KEY`. CI configures a disposable pair. No signer is shared with previews. Rotate both sides together through the environment's existing operator access.

Edited hands stop contributing prior evidence immediately. Deletions cascade derived rows. Archives preserve the canonical hand and financial inputs. Core and adjustment evidence are regenerated after restore. Filtered CSVs use the existing formula-safe encoder and include raw micro-minor amounts and the exact equity fraction.

## Benchmarks

Use `POKERIQ_ADJUSTMENT_BENCHMARK=1 npm test -- src/domain/poker/math/math.test.ts --silent=false` for the Node benchmark. Use `docker exec -i supabase_db_pokeriq psql -X -U postgres -d postgres -v variance=1 < supabase/benchmarks/study_reports.sql` on the isolated stack for reporting, paged supporting rows, and candidate-queue timing. The benchmark inserts 10,000 synthetic hands with 1,000 all-in candidates and rolls the fixture back.

On an Apple M2 with Node 22.15 and local Supabase, 10,000 mixed eligibility checks took 630 ms and 10,000 decision snapshots took 912 ms. A heads-up exact flop calculation took 4.4 ms and a 100,000-outcome preflop calculation took 212 ms. The test worker RSS was 100 MiB. On the 10,000-hand SQL fixture, the selected-currency report took 2.76 s, a page of supporting rows took 2.08 s, and the five-item queue lookup took 301 ms. A local one-hand end-to-end backfill, including signed persistence, completed in 153 ms in Chromium and 331 ms in mobile WebKit. These are local observations.
