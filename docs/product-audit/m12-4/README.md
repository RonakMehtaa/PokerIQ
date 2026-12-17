# M12.4 Historical Leak Analysis

The previous production page opened with two date windows and settings. A player had to configure and run a comparison before finding a decision to review. The default page now leads with review opportunities and links to the existing statistical comparison workspace.

## Screenshots

The production baseline and updated local production build use isolated synthetic hands.

- [Previous default](before/default.webp) and [previous evidence view](before/detail.webp)
- [Study workspace at 1280 × 800](after/summary-1280.webp), [1440 × 900](after/summary-1440.webp), and [1920 × 1080](after/summary-1920.webp)
- [Expanded finding](after/finding.webp), [supporting hands](after/supporting.webp), and [saved study queue](after/queue.webp)

## Acceptance steps

1. Open **Leak Analysis** and choose an import or session in **Scope**. If evidence is pending, select **Continue calculations**. Rates based on incomplete evidence remain provisional.
2. Select **Review hands**. Compare **All eligible**, **Action taken**, and **Other decisions**. For cold calling and reraising, filter by the first recorded raiser. Use Scope for the hero position, table capacity, effective stack group, or pot context. The table shows observed cards and board, the supporting decision, available pot and stack values, and reconciled net in its own unit.
3. Open **Replay** and select **Return to report**. The topic, scope, bucket, and list options carry through. Use the existing historical decision and variance tools for covered pot odds and runout adjustments.
4. Use **Save topic** or **Save hand**, add notes, mark hands reviewed, and complete or reopen the topic. A changed evidence fingerprint flags revised or recalculated evidence while retaining the notes and older revision review history.
5. Open **Compare historical samples** to use the existing clustered comparison and uncertainty controls.

## Coverage and prioritization

Production read-only verification found 913 core-ready hands, 508 advanced-ready hands, and 405 awaiting advanced calculation. Within the advanced-ready set, 156 observed flop-seen hands supported WTSD (61/156) and 61 confirmed showdowns supported W$SD (26/61). Additional calculated hands still have to meet each metric's eligibility rules. Production verification left the account's data intact.

The workspace uses raw weighted opportunity counts. Evidence-ready topics rank ahead of provisional topics, followed by the supporting decision count. The primary list shows one opportunity per category. Small samples still show observed counts. Existing historical comparisons retain their overlap, session coverage, multiplicity and uncertainty requirements.

Review categories include first-in raises and starting hands, cold calls, blind defense and completions, three-bets and four-bets, responses to reraises, street-specific continuation betting, flop check-raises and responses to bets, large river calls, large financial swings, and showdown. Existing Statistics and variance reports show additional context. The supporting-hand opener filter uses the first recorded raise before the supporting decision. Unusual betting structures can distinguish the first recorded raise from a qualified full open. Blind evidence retains the existing steal-opener definition.

Net sorting uses cash big blinds and an explicitly selected tournament's chip totals. Mixed currencies are reported individually. The compact table shows a single effective stack where there is one supported opponent. River break-even pot share requires verified historical pricing and no joined pot layers. Replay presents detail where available. Financial impact describes observed ledger results.

## Persistence and future benchmarks

The owner-scoped queue migration reuses existing evidence and active revisions, returns exact eligible hand and review counts, and supplies a fingerprint across the matching sample. It returns at most 24 rows and the workspace requests 12. Saved topics reuse study reviews and collections. Hand review status continues to apply to each active revision.

A future benchmark needs a separately versioned reference with a documented independent validation method, applicable format, table size, seat roles, stack depths, rake, sizing, opponent assumptions and decision eligibility. Every applicable dimension has to match and be supported. The current analysis provides historical study opportunities and qualified historical comparisons. No independently validated strategic benchmark is configured.

## Performance

Local Chromium navigations against local Supabase used constant synthetic inputs with one hero record per day. Three-bet eligibility requires a record index not divisible by three. A positive outcome also requires a multiple of five. The browser verified these independent counts, exact supporting-hand totals and paged rendering. Timings are single local runs to checked visible content.

| Hands | Three-bets / eligible | Default workspace | Supporting hands |
| --- | ---: | ---: | ---: |
| 100 | 14 / 67 | 257 ms | 264 ms |
| 500 | 67 / 334 | 230 ms | 236 ms |
| 1,000 | 134 / 667 | 238 ms | 258 ms |
| 5,000 | 667 / 3,334 | 661 ms | 568 ms |
