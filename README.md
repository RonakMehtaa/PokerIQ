# PokerIQ

PokerIQ is a planned web app for reviewing completed No-Limit Texas Hold’em cash games and tournaments. The first release is planned to support private, post-session uploads of the account holder’s own PokerCraft hand-history exports under a [working assumption](docs/PLATFORM_COMPLIANCE.md). It also supports synthetic histories and manually recorded completed live-poker hands. Reports will show how each statistic was calculated, how many opportunities it had, and which hands contributed.

This repository currently contains the product specification and engineering research. The application, database, and deployment are future milestones. Offline study means post-session use. The initial web deployment will require connectivity.

| Document | Contents |
| --- | --- |
| [Product vision](docs/PRODUCT_VISION.md) | Audience, study workflow, and release scope |
| [Requirements](docs/REQUIREMENTS.md) | Feature acceptance criteria |
| [FPDB evaluation](docs/FPDB_EVALUATION.md) | Pinned source audit and reuse decisions |
| [Open-source libraries](docs/OPEN_SOURCE_LIBRARIES.md) | Evaluator, equity, and ICM candidates |
| [Architecture](docs/ARCHITECTURE.md) | Stack, module boundaries, security, and testing |
| [Data model](docs/DATA_MODEL.md) | Hands, provenance, sessions, and derivation |
| [Statistic definitions](docs/STAT_DEFINITIONS.md) | Numerators, denominators, and edge cases |
| [Roadmap](docs/DEVELOPMENT_ROADMAP.md) | Priorities and release gates |
| [Platform compliance](docs/PLATFORM_COMPLIANCE.md) | GGPoker policy, launch controls, and review process |
| [Decisions](docs/DECISIONS.md) | Adopted directions and open decisions |
| [Contributor instructions](AGENTS.md) | Development boundaries and verification |

## Development setup status

The initial clone uses `https://github.com/RonakMehtaa/PokerIQ.git` and was empty at checkout. The development machine has Git 2.50.1, GitHub CLI 2.96.0, Node.js 20.19.6, npm 10.8.2, and Python 3.14.2. PostgreSQL, pnpm, Vercel CLI, and Supabase CLI commands were absent from the shell PATH. The HTTPS clone worked. The connected GitHub application reported push and admin permission on the repository. Terminal GitHub CLI reported no signed-in account, and the local HTTPS credential helper did not return a usable credential. Terminal pushes therefore still need authentication. No package installation is needed to read or change this documentation.

The app bootstrap milestone will pin a supported Node LTS release across development, CI, and Vercel, then install dependencies and define the project commands. Keep application environment files, service credentials, and personal hand histories out of Git.
