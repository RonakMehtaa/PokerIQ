# M12.7 verification

The [scope and comparison contract](../../SESSION_ANALYSIS.md) documents report behavior and exact acceptance steps.

## Actual browser captures

Before captures use the prior production deployment and a disposable synthetic account. After captures use the local production build and original synthetic fixtures.

- [Previous session history](before/sessions.webp), [previous comparison](before/compare.webp), and [previous My Statistics](before/statistics.webp)
- Session analysis at [1280 × 800](after/session-1280.webp), [1440 × 900](after/session-1440.webp), and [1920 × 1080](after/session-1920.webp)
- [Historical comparison](after/compare.webp)

## Local performance

The session-history benchmark seeded two hundred synthetic sessions with up to 10,000 completed cash hands. The direct SQL and browser measurements were separate executions against local Supabase. The browser timings stop when the expected observed hand count appears on the production build.

| Observed hands | Session-history SQL | Useful session-history render |
| --- | ---: | ---: |
| 100 | 2,386 ms | 3,193 ms |
| 1,000 | 2,538 ms | 2,715 ms |
| 5,000 | 3,607 ms | 3,723 ms |
| 10,000 | 5,066 ms | 5,353 ms |

A separate SQL-only comparison trial used two disjoint ranges in a 10,000-hand seeded library. The final narrowed projection returned 100 observed hands in 2.84 seconds and 1,000 in 6.98 seconds after local planner statistics were refreshed. Cold development runs at 5,000 and 10,000 took roughly 58 and 72 seconds. Those broad comparisons can exceed the hosted statement deadline. Useful first-render timings above are for the session list, which uses a different read path.

A comparison uses active revisions and a bounded joined sample. The fixed projection reads only comparison evidence for supported scopes. More detailed saved reports use the existing full projection. Session and comparison results can take longer for large contextual queries or cold storage. Narrow the scope if a hosted request times out.

## Coverage and limitations

- Lifetime scopes allow undated hands. Dated trends require usable chronology, and imported session duration is unavailable without recorded start/end evidence for actual playing time.
- Basic financial and descriptive evidence can be shown for one session. Strong statistical comparisons require the existing independent-session and coverage gates. Opponent profile inference and strategic benchmarks remain separate milestones.
- Session selection is bounded to ten IDs per sample. Calculation state reflects active versions, and pending or failed evidence stays out of the corresponding rate.
