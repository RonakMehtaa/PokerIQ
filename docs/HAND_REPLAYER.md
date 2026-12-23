# Hand replayer and study

Open **Hand Replayer** for the completed-hand review queue. Review links in the hand library, session detail, player profiles, positional reports, starting-hand heatmap and statistical evidence open the same workspace with their filters. Queue pages load up to 24 results. Playback loads one hand and nearby queue references. Evidence queues collapse repeated opportunities into distinct hands. When an edit or deletion moves the selected hand out of its queue position, restart the queue or return to the report.

## Playback and evidence

- Playback projects immutable canonical events through the existing exact integer betting ledger. Seats follow the recorded ring clockwise with Hero at the bottom. The seat badge and timeline share the last action and its amount in the recorded currency or tournament chips. The timeline lists the amount added separately for a raise. The next actor appears when standard betting order and the remaining participants establish it. [Before and after screenshots](product-audit/replay-seating/README.md)
- Use play, pause, speed, street jumps or the slider. While the workspace has keyboard focus, Left and Right step, Space plays or pauses, and Home and End jump to the first and final states. The controls work without animation.
- Recorded perspective shows known hero cards and reveals other cards at their documented observation events. Full recorded information exposes all recorded exact cards for historical review. The canonical model stores exact cards or unknown observations. A rank without an observed suit remains an unknown exact card.
- When action evidence is incomplete, the replay preserves recorded events and keeps unsupported pots, contributions and stacks unavailable. Manual partial hands do not establish a complete betting prefix. A reported outcome is displayed separately from a reconciled result. Settlement shows recorded main and side pots, eligible seats, multiple awards, rake and fees, and separate runouts where those observations exist.
- A replay checkpoint exposes the canonical event, before/after betting ledger snapshots, exact amounts, observed cards and seats. Future decision-point tools can use these inputs. Historical player profiles are links from the seat details panel.

## Notes, review and backup

Whole-hand notes and tags use the hand library. Review later is the existing flag tag. Street and action annotations and review completion are stored per immutable revision. A new revision is unreviewed and older notes remain labeled with their original revision. Save a note before navigating away. Active live-session hands are excluded from the study routes and the note and review write policies.

Portable backups include the new annotations and completion records when restoring a new hand graph. M4.3 backups remain readable. The archive's non-destructive duplicate rules preserve the existing graph and its annotations when a duplicate hand already exists.

## Local benchmarks

Run `POKERIQ_REPLAY_BENCHMARK=1 npm test -- src/domain/poker/replay.test.ts --silent=false`. The local run averaged 0.083–0.129 ms to construct a replay and 0.001–0.004 ms to seek across three original synthetic fixtures. This isolates the replay engine from browser rendering and network latency.
