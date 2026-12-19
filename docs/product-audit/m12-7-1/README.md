# M12.7.1 mobile live logging

The previous logger used the same detailed form for a quick note. The user opened the first card slot and scrolled past action controls to record an outcome. Board cards were below the action timeline. Editing a recent hand took a trip through its action menu. Cash setup and cash-out showed optional fields alongside everyday fields.

Quick Log opens ready for the first hole-card rank and places the result with the cards. Detailed Log opens directly from the session and carries the same draft when switching modes. Selecting a postflop street opens its card picker. Common recorded amounts are one tap away. Recent hands expose editing directly. Starting a cash session reuses its venue and game settings and asks for the actual new buy-in. The cash-out form keeps adjustments in a disclosure. Hand outcomes and reported net amounts are distinct from session cash flow.

## Browser walkthrough

Actual dark-mode captures from the local production builds in Playwright WebKit with the iPhone 15 profile. Both runs used a disposable account and synthetic hands.

| Step | Before | After |
| --- | --- | --- |
| Session setup | [Setup](before/01-setup.webp) | [Setup](after/01-setup.webp) |
| Active session | [Active session](before/02-active.webp) | [Active session](after/02-active.webp) |
| Hand entry | [Detailed form](before/03-entry.webp) | [Detailed form](after/03-entry.webp) |
| Card selection | [Card picker](before/04-card-picker.webp) | [Quick card picker](after/04-card-picker.webp) |
| Street transition | [Flop](before/05-street.webp) | [Flop](after/05-street.webp) |
| Action entry | [Amount entry](before/06-action.webp) | [Amount entry](after/06-action.webp) |
| Hand saving | [Saved and next](before/08-saved.webp) | [Saved and next](after/08-saved.webp) |
| Recent hands | [Recent hands](before/07-recent.webp) | [Recent hands](after/07-recent.webp) |
| Session completion | [Cash-out](before/09-end.webp) | [Cash-out](after/09-end.webp) |

| Scenario | Before | After | Automated time, before → after |
| --- | ---: | ---: | ---: |
| A. Position, two hole cards, and result | 9 taps | 8 taps | 0.88 → 0.97 s |
| B. Position, preflop raise and fold | 6 taps | 6 taps | 0.63 → 0.59 s |
| C. Six actions and four board cards across three streets | 29 taps | 25 taps | 2.87 → 2.66 s |
| D. Correct a recorded check to a fold in the current draft | 3 taps | 3 taps | 0.32 → 0.18 s |
| E. Resume a draft, lose the first save response, then retry | 3 taps | 3 taps | 0.39 → 0.42 s |

Counts start at the selected flow entry and end at the recorded action or confirmed save. The browser performed taps as fast as controls were ready, without screenshot time, thinking time, or physical keyboard input. These figures measure interactions and approximate automation time. The 5–10, 10–15, and 20–30 second real-use goals still need a physical-device trial.

## Reliability

- Quick hands use the existing selective, partial-note coverage. Adding details later preserves the revision history and sampling classification. Unknown cards, amounts and action sequences stay unknown.
- The ordinary logger shows local draft status. When a save is unconfirmed, **Retry save** uses the same submission. The button disables while a save is in flight, and a repeated tap cannot submit another hand.
- The offline logger uses the existing passphrase-encrypted vault and synchronization queue. The Chromium browser regression checks encrypted storage, reload and resume, authentication failure, reconnection, a single confirmed save, and conflict handling. The mobile WebKit runner reported a network-process error during the first full offline test. Offline preparation is for cash sessions.
- Layout checks cover 320, 375, 390, and 430 CSS pixels. Mobile WebKit is a simulation. Physical iPhone keyboard, hardware app switching, and installed PWA behavior still need a device trial.
- This release uses the existing database schema.
