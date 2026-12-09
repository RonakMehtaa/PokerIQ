# Platform compliance

Policy reviewed on 2026-12-08. GGPoker’s Ontario terms incorporate the Security and Ecology Policy, and the Ontario policy URL redirected to the network policy version 20261029 at review time. Confirm the account’s jurisdiction and applicable terms before any expansion. [Ontario terms](https://ggpoker.ca/terms-conditions/) · [Network policy](https://ggpoker.com/network/security-ecology-policy/)

## GGPoker and PokerCraft

| Source | Finding |
| --- | --- |
| Network policy §§2–3 | External assistance during play and automated decision-making or actions are prohibited. |
| Network policy §6 | Restrictions cover screening, targeting, or avoiding users. |
| Network policy §§7.1–7.3 | Accumulating other players’ histories is data mining. The policy expressly prohibits third-party import or conversion of histories from poker tables or PokerCraft and restricts granting access to PokerCraft data or sharing personal histories. |
| Ontario help center | Describes official downloads for personal offline analysis and separately describes third-party import/conversion and external sharing restrictions. A download option does not grant permission to feed a hosted tracker. |
| Ontario security announcement | Lists PokerTracker 4 and other tools among prohibited third-party software and directs players to close these applications before launching GGPoker. |

[Policy text](https://ggpoker.com/network/security-ecology-policy/) · [Ontario help center](https://help.ggpoker.ca/article/Can-players-share-their-results-or-data-online) · [Ontario announcement](https://ggpoker.ca/blog/new-security-measures/?tab=all)

On 2026-12-08, the project owner chose to plan on the assumption that account holders may manually upload their own completed PokerCraft NLHE hand-history exports to private PokerIQ cloud storage for post-session study. GGPoker permission for that workflow remains unverified, and the published restrictions above apply as written. The assumption covers cash and tournament hand histories. Separate tournament summaries and automated PokerCraft account access are outside its scope.

## Launch behavior

- Plan for manual uploads of the user’s own completed PokerCraft exports alongside the synthetic adapter and live entry form. Label source provenance, ask for source attestation, and keep uploaded originals private to the owner. Apply format and provenance checks across ingestion and restore. Use original synthetic PokerCraft-format fixtures and manually recorded completed live hands in development and testing.
- Use private reports, owner-scoped aliases, authorized export and deletion, and synthetic fixtures in CI. Keep production histories out of telemetry, public previews, crash dumps and Git. Respect live venue recording and participant privacy rules.
- Exclude HUDs, real-time charts or calculators during play, poker-client interaction, live opponent profiling, decision prompts, scraping, watching directories used by clients, and gameplay automation. Calculator and reporting flows are designed for completed-session review. A hosted app cannot reliably determine whether a player has a poker client running.
- Check additional import sources against their current rules. Record any GGPoker clarification with the account jurisdiction, date and stated conditions, including whether it covers manual upload, server-side parsing and private cloud storage.
