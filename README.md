# PokerIQ

PokerIQ is a planned web app for reviewing completed No-Limit Texas Hold’em cash games and tournaments. The first release is planned to support private, post-session uploads of the account holder’s own PokerCraft hand-history exports under a [working assumption](docs/PLATFORM_COMPLIANCE.md). It also supports synthetic histories and manually recorded completed live-poker hands. Reports will show how each statistic was calculated, how many opportunities it had, and which hands contributed.

M1.1 provides a responsive analytics workspace with a synthetic Overview dashboard and placeholder routes for the rest of the product. The product specification and engineering research are linked below. Offline study means post-session use. The initial web deployment will require connectivity.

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

Use the Node.js 22.23.5 LTS version pinned in `.nvmrc` and npm. With nvm, run `nvm install` and `nvm use`.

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

## M1.1 dashboard

Overview uses an original synthetic sample ending December 6, 2026. Cash/tournament, date, stakes and format controls update the same summary, charts and sessions table. Date presets are relative to the sample end date. Rates are precomputed fixture values. Session totals and chart series are assembled in the application layer.

Use the sidebar control to collapse desktop navigation, or open the drawer on a smaller screen. The theme control switches between dark and light and saves the choice in the browser.

## Project layout

- `src/app` contains Next.js routes and page composition.
- `src/components` contains workspace UI and shadcn/ui primitives.
- `src/domain` is reserved for independently testable poker rules.
- `src/application` is reserved for use cases and ports, including the current synthetic Overview data and view model.
- `src/data` is reserved for persistence adapters.
- `src/lib` contains shared UI and public environment utilities.
- `tests/e2e` contains production-mode browser checks.
