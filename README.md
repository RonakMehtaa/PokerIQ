# PokerIQ

PokerIQ is a web app for reviewing completed No-Limit Texas Hold’em cash games and tournaments. It supports private, post-session uploads of the account holder’s own PokerCraft hand-history exports under a [working assumption](docs/PLATFORM_COMPLIANCE.md). It also supports synthetic histories and manually recorded completed live-poker hands. Reports show how statistics were calculated, how many opportunities contributed, and which hands support them.

The workspace includes a real account dashboard, hand Library, live logging, post-session study and portable archives. The labeled demo at `/demo` uses synthetic data.

| Document | Contents |
| --- | --- |
| [Large imports and data management](docs/LARGE_IMPORTS.md) | Import limits, desktop workflow, and confirmed reset |
| [Getting started](docs/GETTING_STARTED.md) | iPhone installation, live logging, import, reports, and recovery |
| [Release readiness](docs/RELEASE_READINESS.md) | Verification, security, capacity, and deployment status |
| [Manual acceptance](docs/MANUAL_ACCEPTANCE.md) | Checks that require an iPhone or user mailbox |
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
supabase start
npm run dev
```

Open [localhost:3000](http://localhost:3000). To change the workspace name, copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_APP_NAME`. Next.js loads the file and inlines public variables into the client bundle. Keep secrets out of public variables and local environment files out of Git. The authenticated workspace requires the Supabase settings described below.

| Command | What it verifies |
| --- | --- |
| `npm run lint` | ESLint and Next.js rules |
| `npm run typecheck` | Next.js route types and strict TypeScript |
| `npm test` | Vitest unit tests |
| `npm run format:check` | Prettier formatting for the application and tooling |
| `npm run build` | Production build |
| `npm start` | Serve the production build |
| `npm run test:e2e` | Chromium checks for desktop and mobile navigation and unknown routes |

Install the browser once with `npx playwright install chromium`. Run `npm run build` before the browser suite. Playwright starts a dedicated production server on port 3100 and tests against the local Supabase stack.

## Synthetic demo

The demo uses an original synthetic sample ending December 6, 2026. Cash/tournament, date, stakes and format controls update the same summary, charts and sessions table. Date presets are relative to the sample end date. Rates are precomputed fixture values. Session totals and chart series are assembled in the application layer.

Use the sidebar control to collapse desktop navigation, or open the drawer on a smaller screen. The theme control switches between dark and light and saves the choice in the browser.

## Vercel deployment

- [Production app](https://pokeriq-jet.vercel.app)
- [Vercel project dashboard](https://vercel.com/ronak-mehtas-projects-36e56a6a/pokeriq)

The Vercel Hobby project builds the Next.js application from the root of [RonakMehtaa/PokerIQ](https://github.com/RonakMehtaa/PokerIQ), using Node.js 22.x, `npm ci`, and `npm run build`. Vercel manages the Next.js output and selects the Node.js patch version. Local development and GitHub Actions use the version in `.nvmrc`. The authenticated dashboard uses stored account activity. A labeled synthetic dashboard remains available at `/demo`. Production supplies Auth configuration through Vercel environment variables. The workspace uses owner-scoped profiles, canonical poker tables, and private Storage for uploaded originals.

Vercel’s GitHub integration automatically builds pushes to `main` as Production. When a build succeeds, Vercel updates the production domain. Pushes to other branches and eligible pull requests produce Preview deployments, which use Vercel Authentication under Standard Protection. GitHub Actions independently runs lint, type checking, Vitest, the production build, and Chromium tests. [Vercel for GitHub](https://vercel.com/docs/git/vercel-for-github) · [Deployment protection](https://vercel.com/docs/deployment-protection)

The optional `NEXT_PUBLIC_APP_NAME` variable defaults to `PokerIQ`. If branding changes, set it for the intended Vercel environments and redeploy. Next.js embeds this value in browser code. Keep local environment files and `.vercel/` out of Git.

### Roll back production

Open **Deployments** in the Vercel project dashboard, find the previous healthy production deployment, and choose **Instant Rollback** from its menu. Verify the public domain after traffic moves. Hobby supports rollback to the previous production deployment. For an older revision, revert the unwanted change in Git and push the revert to `main` so Vercel builds it. After an instant rollback, promote a validated deployment in the dashboard to resume the production rollout if Vercel has paused automatic promotion. [Vercel Instant Rollback](https://vercel.com/docs/instant-rollback)

### Hobby limits

Expected recurring infrastructure cost is **$0** on Hobby for this personal, non-commercial deployment. Production and preview builds share the team’s usage limits, including deployment and build quotas. Hobby may temporarily restrict usage when a quota is exhausted. Git-triggered deploy eligibility is also subject to Hobby’s commit-author rules. [Hobby plan](https://vercel.com/docs/plans/hobby) · [Vercel limits](https://vercel.com/docs/limits) · [Git deployment eligibility](https://vercel.com/docs/git)

## Statistics

Open **Statistics** after importing completed hands or finishing a live session. **Calculate next batch** updates the core metrics and **Calculate advanced batch** processes the independent advanced version. Both can resume without reimporting hands. Pending and failed revisions are visible next to available values.

Use **Advanced dimensions** to filter by pot type, dealt-in count, flop cohort, position, initiative, effective stack or starting-hand class. The **Evidence and exclusions** links open matching hands and show supporting action numbers. Select **Descriptive** to study known observations from selected live hands. The default frequency sample excludes selective logging. See the [statistic definitions](docs/STAT_DEFINITIONS.md#m42-advanced-evidence-v1).

## Historical study

Open **Players → Hero profile** for your tendencies, or **Reports** for positional analysis and the 169-class starting-hand matrix. Historical comparison uses the same filters and evidence versions. See the [study reports guide](docs/STUDY_REPORTS.md) for sampling, financial units and hand drill-down.

## Backups and recovery

Open **Settings → Data Management** and select **Prepare backup**, then **Download backup**. The archive is an unencrypted ZIP. Store it in a location you trust. Use **Validate archive** and **Confirm restore** to merge it into a compatible PokerIQ account. The [portable archive guide](docs/PORTABLE_ARCHIVE.md) covers recovery, exclusions and limits.

## Authentication and Supabase

Production uses the [PokerIQ Supabase project](https://supabase.com/dashboard/project/liupdsxnpwchapfgheee) on the Free plan in Canada Central. The app uses a Supabase publishable key and Supabase SSR cookies. The request proxy refreshes sessions and the workspace layout independently verifies the signed user on the server. The initial migration provisions one read-only profile per Auth user. Row-level security allows each account to read only its own profile.

### Local development and tests

1. Start Docker and install Supabase CLI 3.5.0 or later. Run `supabase start` from the repository.
2. Copy `.env.example` to `.env.local`. Use the local API URL and publishable key reported by `supabase status`. Set `POKERIQ_APP_URL=http://localhost:3000` and either opt into local signup with `POKERIQ_ALLOW_REGISTRATION=true` or provision a local test user. Open verification and reset messages in [the local mailbox](http://127.0.0.1:54324) in the browser that requested the link.
3. Run `supabase test db` for profile, poker, import transaction, and isolation checks. To run Playwright, set `SUPABASE_URL=http://127.0.0.1:54321` and `SUPABASE_PUBLISHABLE_KEY` to the local key in the shell, run `npm run build`, then `npm run test:e2e`. The tests use only the loopback API and mailbox. CI starts a fresh local Supabase stack.

### Production access

Vercel Production uses `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `POKERIQ_APP_URL=https://pokeriq-jet.vercel.app`, and `POKERIQ_ALLOW_REGISTRATION=false`. Preview deployments disable Auth even if variables are accidentally copied into Preview. Supabase allows the exact `/auth/callback` and `/auth/recovery` paths at the production origin and localhost development origins. There are no wildcard redirect destinations.

Public signup is also disabled in hosted Supabase Auth. For a private workspace, a project administrator can provision a confirmed user through **Authentication → Users**. If you later enable registration, enable it in Supabase and set `POKERIQ_ALLOW_REGISTRATION=true` in the intended app environment. Both the registration and recovery email links should be opened in the original browser so it can complete the PKCE exchange.

Supabase’s default hosted email sender is limited to organization team addresses and is rate-limited. To deliver account verification, recovery, or invitations to other addresses, configure a custom SMTP provider. For email invitations, use a template that targets `/auth/callback?type=invite&token_hash={{ .TokenHash }}`. [Supabase email delivery limits](https://supabase.com/docs/guides/auth/auth-smtp) · [Supabase SSR](https://supabase.com/docs/guides/auth/server-side/creating-a-client?framework=nextjs&queryGroups=framework)

## Project layout

- `src/app` contains Next.js routes and page composition.
- `src/components` contains workspace UI and shadcn/ui primitives.
- `src/domain` is reserved for independently testable poker rules.
- `src/application` is reserved for use cases and ports, including finance reporting and the synthetic demo view model.
- `src/data` is reserved for persistence adapters.
- `src/lib` contains shared UI and public environment utilities.
- `tests/e2e` contains production-mode browser checks.


## Hand history imports

Open **Import Data** from the workspace sidebar. Select up to four UTF-8 `.txt` files and confirm the source attestation. PokerIQ interchange and supported PokerCraft-format NLHE text can be mixed in one batch. Files may contain up to 100 records and 1 MiB each, for a maximum of 400 records and 4 MiB per batch.

The import summary shows accepted and partial hands, duplicates, conflicts, rejections, and unsupported records. Use **Details** in import history for diagnostics and authenticated downloads of originals. Use **Resume** to continue a saved checkpoint. If an upload was interrupted before verification, select the original file again.

The [import design and limits](docs/HAND_HISTORY.md#transactional-import) describe Storage, recovery, and duplicate behavior. See [platform compliance](docs/PLATFORM_COMPLIANCE.md) for the supported source workflow.


## Financial reports

Overview presents account activity, separate session and hand profitability, and a monthly activity calendar. Sessions has a searchable history, owner-scoped detail, and comparison. Reports → Profitability groups live and online results, displays historical session drawdown, and links to filtered CSV exports. Set a reporting timezone in Settings. See the [financial reporting guide](docs/FINANCIAL_REPORTS.md) for accounting, coverage, and limits.


## Hand replayer

Open Hand Replayer to review completed hands. The hand library and historical reports open filtered playback queues. Whole-hand notes and tags stay with the hand. Street and action observations and completion status follow the selected revision. See the [replayer guide](docs/HAND_REPLAYER.md) for controls, evidence limits and backups. Open **Analyse Hand** from Replay or Leak Analysis for a private decision review, verified math, and guided follow-ups. The optional Gemini demo uses synthetic data. See [historical hand review](docs/HISTORICAL_HAND_REVIEW.md).


## Hold’em equity calculator

Open Calculators for an explicit known-card or weighted-range scenario. From Hand Replayer, open a historical checkpoint with its recorded board and the selected hole-card visibility. Calculations run locally in a cancellable browser worker. See the [equity guide](docs/EQUITY.md) for input syntax, exact and simulation limits, and verification.


## Historical decision and all-in study

Calculators provides pot odds, SPR and explicit EV scenarios. Replay can show mathematical evidence for a selected recorded decision. Reports → All-in variance compares actual and covered adjusted cash-hand results, provides resumable derivation and exports the supporting evidence. See the [historical math guide](docs/HISTORICAL_MATH.md).

## Advanced Analysis

Open **Reports → Advanced Analysis** to combine historical filters, compare cohorts, save reusable views, and replay supporting hands. See the [analysis guide](docs/ADVANCED_ANALYSIS.md) for sampling, evidence and query limits.

## Study Diagnostics

Compare completed cash-game samples, inspect uncertainty and coverage, and save observation notes and supporting hands for later review. See the [Study Diagnostics guide](docs/STUDY_DIAGNOSTICS.md).
