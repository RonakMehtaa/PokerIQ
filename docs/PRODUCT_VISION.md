# Product vision

PokerIQ helps a player review completed No-Limit Texas Hold’em cash games and tournaments. The user opens a private study library after a session, records or imports permitted hands, inspects results, and drills into the hands behind a statistic. PokerTracker 4 provides a capability benchmark for analytics. PokerIQ has its own interface and metric definitions. [PokerTracker 4 results guide](https://docs.pokertracker.com/pt4/tutorials/tournaments/net-adjusted-winnings-graphs/) · [LeakTracker guide](https://docs.pokertracker.com/pt4/tutorials/hand-analysis-and-tools/leaktracker/)

## Study workflow

1. Record a completed live hand or upload a supported file, including the player’s own PokerCraft export under the project’s working assumption. Resolve reported issues and see which records were accepted, partial, duplicated, or rejected.
2. Group completed hands into sessions and review cash results, tournament finishes, and observed tendencies.
3. Filter by position, stack depth, hand class, or betting line and open the relevant hands in a replayer.
4. Use calculators with explicitly supplied cards, ranges, stacks, or prizes. Save observations with the hands that support them.
5. Export a private, restorable archive.

The first useful release lets a player import, correct, replay, and analyze the same set of hands with totals that reconcile. Later releases add opportunity-aware notes, statistically qualified self-review flags, and custom reports. Formula versions, evidence coverage, and drill-down links should be visible throughout.

The launch plan includes privately stored uploads of the player’s own PokerCraft exports. Development and testing use synthetic histories and manually recorded completed live hands. Study is post-session. Live HUDs, poker-client integration, real-time guidance, gameplay automation, scraping, shared opponent databases, and AI services are outside the product scope. See [platform compliance](PLATFORM_COMPLIANCE.md).
