# Decisions

Initial engineering decisions recorded 2026-12-08. Updates should record the reason, scope, and verification needed to reverse or refine a decision.

| ID | Status | Decision |
| --- | --- | --- |
| D01 | Adopted | Build private post-session study for NLHE cash and tournaments. Use synthetic histories and manually recorded completed live hands for development. |
| D02 | Adopted | Use a TypeScript modular monolith, PostgreSQL and managed Auth. Keep framework and persistence details outside poker calculations. Evaluate native acceleration after measurements. |
| D03 | Adopted | Independently implement the canonical model, parsers, metrics and study workflows. Exclude FPDB implementation, fixtures and dependencies from PokerIQ unless a separate licensing decision approves specific material. |
| D04 | Adopted | Retain immutable raw provenance, explicit unknowns and revisions. Version metrics and expose raw opportunity counts and evidence. |
| D05 | Adopted | Keep actual monetary and chip amounts in integer units and use exact decimals or rational values for theoretical results. Avoid pooling unrelated currencies or chip units. |
| D06 | Proposed | Use independent TypeScript ranking and equity orchestration with offline differential oracles. Consider PH Evaluator only if the benchmark and review gate is met. |
| D07 | Open | Select the initial supported Node LTS version, pinned package versions, deployment configuration, and CI budget at scaffold time. |
| D08 | Open | Decide product licensing and any source-availability policy before external distribution or any copyleft integration. |
| D09 | Open | Calibrate session inactivity, import budgets and performance release thresholds with synthetic workloads. |
| D10 | Open | Set up terminal authentication before pushing from the local checkout. The connected GitHub application already reports push and admin permission. |
| D11 | Planning assumption | Include manual, private cloud upload of the account holder’s own completed PokerCraft exports for post-session study. The project owner chose this assumption on 2026-12-08. GGPoker permission is unverified and the published restrictions remain documented. |

See [research](FPDB_EVALUATION.md), [libraries](OPEN_SOURCE_LIBRARIES.md), and [platform policy](PLATFORM_COMPLIANCE.md).
