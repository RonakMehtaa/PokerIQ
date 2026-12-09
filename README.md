# PokerIQ

PokerIQ is a planned web app for reviewing completed No-Limit Texas Hold’em cash games and tournaments. The first release is planned to support private, post-session uploads of the account holder’s own PokerCraft hand-history exports under a [working assumption](docs/PLATFORM_COMPLIANCE.md). It also supports synthetic histories and manually recorded completed live-poker hands. Reports will show how each statistic was calculated, how many opportunities it had, and which hands contributed.

The application skeleton provides a responsive workspace, a synthetic Overview preview, and placeholder routes. The product specification and engineering research are linked below. Offline study means post-session use. The initial web deployment will require connectivity.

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

## Local development

Use Node.js 22.15 or later in the 22.x LTS line and npm. Version managers can read `.nvmrc`.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). To change the workspace name, copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_APP_NAME`. Next.js loads the file and inlines public variables into the client bundle. Keep secrets out of public variables and local environment files out of Git. The default configuration requires no environment variables.

| Command | What it verifies |
| --- | --- |
| `npm run lint` | ESLint and Next.js rules |
| `npm run typecheck` | Next.js route types and strict TypeScript |
| `npm test` | Vitest unit tests |
| `npm run format:check` | Prettier formatting for the application and tooling |
| `npm run build` | Production build |
| `npm start` | Serve the production build |
| `npm run test:e2e` | Chromium checks for desktop and mobile navigation and unknown routes |

Install the browser once with `npx playwright install chromium`. Run `npm run build` before the browser suite. Playwright starts a dedicated production server on port 3100.

## Project layout

- `src/app` contains Next.js routes and page composition.
- `src/components` contains workspace UI and shadcn/ui primitives.
- `src/domain` is reserved for independently testable poker rules.
- `src/application` is reserved for use cases and ports.
- `src/data` is reserved for persistence adapters.
- `src/lib` contains shared UI and public environment utilities.
- `tests/e2e` contains production-mode browser checks.
