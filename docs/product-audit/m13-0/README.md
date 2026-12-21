# M13.0 verification

See the [Game Assessment contract](../../GAME_ASSESSMENT.md) for rule behavior and acceptance steps.

## Browser captures

Actual Chromium renders from the local production build with synthetic data.

- [Small completed session](small-session.webp)
- [5,000-hand historical sample](large-history.webp)
- [Historical comparison](comparison.webp) and [light theme](comparison-light.webp)
- [Insufficient evidence](insufficient.webp)
- [Pending calculations](pending.webp)
- [Expanded evidence and supporting links](expanded.webp)

The regression exercises 1280 × 800, 1440 × 900 and 1920 × 1080. The expanded evidence verifies a synthetic USD 3.20 result against its supporting report. The independent rate fixtures expect a consolidated VPIP/PFR and calling finding, equivalent priorities after a sign reversal in winnings, and suppression of a pooled change after holding position composition fixed.

## Performance

Single-scope measurements on a 10,000-hand local synthetic library with 200 grouped sessions and sparse stored decision evidence. The two runs measure different requests. SQL is a direct authenticated query. Browser time starts at navigation and stops when the correct observed count renders in the local production build. The browser fixture uses descriptive sampling for manually generated histories.

| Selected hands | SQL | Useful browser render |
| --- | ---: | ---: |
| 100 | 2.51 s | 3.09 s |
| 1,000 | 2.64 s | 2.96 s |
| 5,000 | 4.05 s | 4.47 s |
| 10,000 | 7.05 s | 7.04 s |

The 1,000- and 5,000-hand renders met the local targets on the sparse fixture. A denser fixture with six stored metrics per hand rendered in 3.15, 4.00 and 7.69 seconds at 100, 1,000 and 5,000 hands. Its 10,000-hand request reached the query deadline and displayed the scope-narrowing message. The large-history screenshot uses the denser fixture. Two-sample queries, cold hosted reads, and diagnostic resampling can increase latency. Narrow the dates or select sessions if the hosted query hits its deadline. Strong comparison inference uses the existing 6,000-candidate diagnostic bound and additional coverage gates. No physical user-comprehension timing was collected.

## Verification separation

- Unit tests cover consolidation, small-sample and selective-sample limits, neutral and contradictory evidence, outcomes independent of study priorities, overlapping financial lenses, comparison adjustment and exact M9.2 agreement.
- Database tests check weighted opportunity fractions, mixed units, pending evidence, active-revision invalidation, deletion, overlap and owner isolation.
- Browser tests exercise pending to calculated evidence, scoped sessions, the comparative state, theme, and supporting report links.
