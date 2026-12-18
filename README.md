# Tally

**Live app:** [tally-spa.vercel.app](https://tally-spa.vercel.app) · **API health:** [tally-api-f95d.onrender.com/health](https://tally-api-f95d.onrender.com/health)

[![CI](https://github.com/Hirushikanth/Tally/actions/workflows/ci.yml/badge.svg)](https://github.com/Hirushikanth/Tally/actions/workflows/ci.yml)
[![Coverage — static, self-reported (as of 2026-12-17)](https://img.shields.io/badge/coverage-94.2%25%20statements%20%C2%B7%2089.89%25%20branches%20%C2%B7%2097.16%25%20functions%20%C2%B7%2096.61%25%20lines-2ea44f)](docs/archive/testing/manual/phase-5/README.md)

Tally is a ledger-based collaborative expense tracker for trips, roommates, and
groups — built on real accounting principles instead of ad-hoc splitting math.
Every expense, loan, repayment, refund, settlement, and adjustment enters an
immutable journal; balances, ledger views, and settle-up suggestions are
derived from that journal on every read. **A ledger never lies.**

> **Coverage badge note:** the coverage badge is **static and self-reported**,
> not live CI output. It records the local `pnpm --filter frontend
> test:coverage` run on Node 24 on **2026-12-17** (54 files / 397 tests;
> thresholds 40/40/40/30) documented in the
> [Phase 5 baseline record](docs/archive/testing/manual/phase-5/README.md).

## Try the public demo (read-only)

The v1.1.0 production stack is live — SPA on Vercel, API on Render, PostgreSQL
on Neon. Open [tally-spa.vercel.app](https://tally-spa.vercel.app) and sign in
with the public demo account:

| Email | Password |
|---|---|
| `demo@tally.app` | `DemoOnly2026` |

These credentials are **public by design and non-production** — they are not
leaked secrets. The account owns one richly populated **archived** trip,
**Kandy Weekend — demo** (LKR; 5 travelers, 9 events covering all six event
types), which is **read-only for everyone including its owner** (D4): write
controls are hidden and direct API writes return `409`. The demo reset is
additive (a new dated trip) because the journal is append-only for every role.
Seed script, reset procedure, and recovery questions are documented in
[`docs/operations/DEMO.md`](docs/operations/DEMO.md).

The API runs on Render's free tier, so the first request after idle can take
30–60 seconds; after ~8 seconds the SPA shows a dismissible "server may be
waking up" notice while the request continues. Details in
[`docs/operations/DEPLOYMENT.md`](docs/operations/DEPLOYMENT.md).

## Screenshots

Captured from the deployed **v1.1.0** app on 2026-12-17 — light theme
(**Paper & Copper**) and dark theme (**Night Teal**) at 1440 px, plus 390 px
mobile. All files live under
[`docs/assets/screenshots/`](docs/assets/screenshots/).

| Desktop | Desktop |
|---|---|
| ![Login — light, 1440](docs/assets/screenshots/01-login-light-1440.png) | ![Trips — dark, 1440](docs/assets/screenshots/02-trips-dark-1440.png) |
| ![Archived demo dashboard — light, 1440](docs/assets/screenshots/03-dashboard-light-1440.png) | ![Balances — dark, 1440](docs/assets/screenshots/04-balances-dark-1440.png) |
| ![Settle up — light, 1440](docs/assets/screenshots/05-settle-light-1440.png) | ![Member ledger — dark, 1440](docs/assets/screenshots/06-ledger-dark-1440.png) |
| ![Dashboard mobile — light, 390](docs/assets/screenshots/07-dashboard-mobile-light-390.png) | ![Balances mobile — dark, 390](docs/assets/screenshots/08-balances-mobile-dark-390.png) |

## Why a ledger

Most splitting apps treat balances as mutable numbers that get patched
whenever someone adds or edits an expense, so history is overwritten and
disagreements become "who changed the total?". Tally records every financial
fact as an immutable **Business Event** (`SHARED_EXPENSE`, `LOAN`, `REPAYMENT`,
`REFUND`, `SETTLEMENT`, `ADJUSTMENT`). Nothing is ever edited or deleted;
mistakes are corrected by appending a new event that nets out the error, so
both the mistake and the fix stay visible forever.

A single unified, append-only **journal** (`Posting` table) per trip is the one
source of truth. Every event type posts through the pure **Posting Engine**, and
PostgreSQL enforces the invariants at the database level: postings for an event
sum to exactly zero, every event has at least one posting, refunds obey allowed
sources and per-refund/cumulative caps, cross-trip postings are rejected, and
`UPDATE`/`DELETE` on `Posting`/`BusinessEvent` fail for every connection,
including the owner (triggers are the guarantee; a conditional revoke from
`app_runtime` adds defense in depth). Balances, the member ledger, and
settle-up suggestions are computed from `SUM(Posting.amount)` on read — they
are never stored as independent truth. Settle-up is a read-only suggestion that
becomes a real ledger entry only when a settlement is actually recorded.

The result is a ledger where application bugs or direct SQL cannot silently
corrupt balances: an archived trip is frozen, a member cannot leave with a
non-zero balance, a refund can never exceed its source, and every trip nets to
zero.

## Architecture

```mermaid
flowchart LR
    C[Controllers] --> S[Application Services]
    S --> P["Posting Engine (pure functions)"]
    P --> R[EventsRepository]
    R --> DB[(PostgreSQL)]
    DB -.->|"SUM(Posting.amount) on every read"| Q["Derived on read, never stored: balances · member ledger · settle-up suggestions"]
```

Strict one-directional layering, designed so the accounting core is testable in
complete isolation:

- **Posting Engine** (`backend/src/posting-engine/`) — pure functions, no Nest
  decorators, no Prisma, no side effects. One function per event type, all
  funneled through a shared zero-sum guard. Extractable into its own package
  with zero code changes.
- **Repository** — `EventsRepository` is the only place event/posting **writes**
  go through Prisma; it persists `BusinessEvent` + `Posting[]` in one atomic
  `$transaction`. Other services use `PrismaService` directly for reads,
  lookups, and non-event persistence.
- **Metadata isolation** — `category`, `notes`, and `attachments` are split off
  at the Service boundary and never reach the Posting Engine.
- **Read path** — `GET /trips/:tripId/ledger/balances`, the member ledger, the
  read-only trip summary (`GET /trips/:tripId/summary`), and settlement
  suggestions are all live projections; `BalanceSnapshot` was removed in v1.1.0
  (D2).

See [`docs/accounting/ACCOUNTING.md`](docs/accounting/ACCOUNTING.md) (the
accounting constitution),
[`docs/architecture/ARCHITECTURE.md`](docs/architecture/ARCHITECTURE.md), and
[`docs/architecture/PROJECT_CONTEXT.md`](docs/architecture/PROJECT_CONTEXT.md)
for the full design. All project documentation is indexed in
[`docs/README.md`](docs/README.md); manual QA records are indexed in
[`docs/testing/README.md`](docs/testing/README.md).

## Design decisions & trade-offs

The full record is in [`docs/DECISIONS.md`](docs/DECISIONS.md) (D1–D8 plus
Phase 4/5 implementation notes) and [`SECURITY.md`](SECURITY.md). The honest
trade-offs:

- **Posting Engine purity** — pure, side-effect-free functions make the
  accounting core easy to test and extract, at the cost of explicit wiring and
  serialization around it. Sharing test vectors with the frontend keeps both
  `resolveShares` implementations aligned for display.
- **Append-only journal (D1)** — immutability means corrections are new events
  and storage only grows; mistakes remain visible by design. Triggers enforce
  this for every role, while privilege revokes cannot restrict an owner. The
  conditional `REVOKE UPDATE, DELETE` from `app_runtime` is defense in depth
  and no-ops when that role is absent.
- **Balances always derived (D2)** — removing the `BalanceSnapshot` cache and
  rebuild endpoint leaves one fewer table and write path; reads compute
  balances from `Posting` rows (indexed read path) rather than a materialized
  cache. Accepted at current scale.
- **Archived trips are read-only, `SETTLED` removed (D4)** — archive is
  owner-only and idempotent; archived trips reject event/member writes with
  `409`, and the unused `SETTLED` status is gone. Historical frozen trips are
  the intended use of archive.
- **Refund integrity and leave-at-zero (D5)** — refunds are limited to
  `SHARED_EXPENSE`/`LOAN` sources with per-refund and cumulative caps, enforced
  in the service and by database triggers/tests. The refund trigger uses a
  transaction-scoped advisory lock (not an UPDATE-privileged row lock) so
  restricted `app_runtime` connections can insert refunds without restoring
  `UPDATE`; concurrent refunds serialize on the source event id.
- **Security-question recovery (D6)** — no email provider is required, recovery
  requires the complete stored answer set, answers are bcrypt-hashed, and reset
  tokens are single-use/atomic. Accepted trade-off: `forgot-password` discloses
  account existence and the security-question text for existing accounts (and
  add-member errors disclose existence to admins). This is documented as
  accepted enumeration, not hidden; revisit with email-based recovery if public
  risk warrants.
- **Tokens in `localStorage` + strict CSP** — access and refresh tokens live in
  `localStorage` and are sent as bearer headers; the frontend sets a strict
  identical CSP on Vercel and nginx (`script-src 'self'`, no inline scripts,
  external `/theme-init.js`). This avoids `httpOnly` cookie CSRF/state
  complexity but is not an XSS-proof storage boundary; refresh tokens are
  hashed server-side, rotate atomically with reuse detection and a replay grace
  window. Rationale and limits are in [`SECURITY.md`](SECURITY.md).
- **Free-tier cold starts (L-2)** — Render's free tier spins the API down after
  idle; Tally shows a slow-request notice after ~8 seconds instead of running
  warm-up automation. Waiting or retrying both work; an always-on instance
  removes the wait.
- **In-memory rate limits** — global 100 req/min and production auth 5/min
  (20/min for refresh/logout) are stored in-process, so limits are per API
  instance, not shared across replicas. Horizontal scaling would need shared
  storage such as Redis.
- **Node 24 (D3)** — `.nvmrc`, `engines.node` (`>=24`), Docker images
  (`node:24-alpine`), CI, and deploy workflows all use Node 24.

## Tech stack

| Layer | Choice |
|---|---|
| Database | PostgreSQL (Neon in production; local 16) |
| ORM | Prisma |
| Backend | Node.js 24 + TypeScript + NestJS |
| Frontend | React 19 + Vite + TypeScript (custom CSS design system, no CSS framework) |
| Client state | Zustand (UI state) + TanStack Query (server state) |
| Auth | JWT access + rotating hashed refresh-token families; security-question recovery (passport-jwt, bcrypt) |
| Theming & motion | Paper & Copper (light) / Night Teal (dark) semantic CSS tokens; CSS keyframe animations (`prefers-reduced-motion` aware); self-hosted fonts |
| Error reporting | Sentry (optional via DSN; enabled in production for v1.1.0, no-op without a DSN) |
| Testing | Jest (backend unit/integration/e2e), Vitest + Testing Library (frontend), Playwright + `@axe-core/playwright` (visual regression and real-browser a11y) |

## Quickstart (local development)

Prerequisites:

- Node.js 24 (`.nvmrc` is committed; `nvm use`)
- [pnpm](https://pnpm.io) 10 (`corepack enable`; `packageManager` pins the
  version)
- PostgreSQL 16 local, or a [Neon](https://neon.tech) free-tier project

```bash
# 1. Database (local Postgres example)
brew install postgresql@16
brew services start postgresql@16
createdb tally_dev

# 2. Environment
cp backend/.env.example backend/.env
# Set DATABASE_URL and JWT_SECRET in backend/.env (never commit .env files)

# 3. Install, generate Prisma client, and apply migrations
pnpm install --frozen-lockfile
pnpm --filter backend exec prisma generate
pnpm --filter backend exec prisma migrate deploy

# 4. Run backend (:3000) + frontend (:5173)
pnpm dev
```

Open <http://localhost:5173>, register an account with recovery questions,
create a trip, and start recording. The frontend proxies `/api` to
`localhost:3000` in development. Optional frontend configuration lives in
`frontend/.env.example` (copy to `.env.local`); leave `VITE_API_URL` unset or
`/api` for the Vite proxy.

To seed the public demo account locally (`demo@tally.app` / `DemoOnly2026`):

```bash
pnpm --filter backend seed:demo
# Add --recreate for an additive reset (new dated archived trip; never deletes)
```

`prisma migrate deploy` applies the full migration history, including the
zero-sum / ≥1-posting / refund triggers, member leave-zero trigger, archived
read-only guard, refresh-token families, read-path indexes, and the conditional
`app_runtime` revoke. See [`docs/operations/DEMO.md`](docs/operations/DEMO.md)
and [`docs/operations/DEPLOYMENT.md`](docs/operations/DEPLOYMENT.md) for the
production topology and the self-hosted Docker Compose stack
(`docker compose up --build -d` serves the app on `http://localhost:8080`).

## Scripts

| Command | Description |
|---|---|
| `pnpm dev` | Run backend + frontend in watch mode |
| `pnpm dev:backend` / `pnpm dev:frontend` | Run one side only |
| `pnpm lint` | Lint all packages (ESLint backend, oxlint frontend) |
| `pnpm test` | All package tests: backend posting engine + integration + e2e (requires local Postgres) and frontend Vitest suite |
| `pnpm --filter backend test:posting-engine` | Pure unit tests for the accounting core — no DB, no mocks |
| `pnpm --filter backend test:integration` | Repository/integrity tests against real Postgres (triggers verified, including restricted-role refund locks) |
| `pnpm --filter backend test:e2e` | HTTP round-trip tests with Supertest |
| `pnpm --filter frontend test` | Frontend Vitest suite (components, API client, a11y) |
| `pnpm --filter frontend test:coverage` | Frontend coverage gate (thresholds 40/40/40/30) |
| `pnpm --filter frontend e2e` | Playwright Tier 1 visual snapshots + real-browser axe (API-mocked production build) |
| `pnpm --filter frontend e2e:a11y` | Real-browser axe scans only |
| `pnpm --filter frontend build` | Type-check + production build (`tsc -b && vite build`) |
| `pnpm --filter frontend check:bundle` | JS bundle-size budgets |
| `pnpm --filter backend build` | Build backend (Nest) |
| `pnpm --filter backend seed:demo` | Seed the read-only public demo account/trip (idempotent; `--recreate` additive) |
| `pnpm --filter backend exec prisma migrate status` | Check migration status |

## Testing strategy

- **Posting Engine** — pure, table-driven unit tests with no mocks and no DB
  (`backend/tests/posting-engine.spec.ts`), mapping to the accounting validation
  checklist (every event sums to zero, ≥1 posting per event, refund requires a
  source and respects caps). Valid share-resolution cases come from
  [`docs/testing/vectors/share-resolution.json`](docs/testing/vectors/share-resolution.json),
  shared with the frontend suite.
- **Repository / integration** — deliberately **not mocked**: they hit a real
  PostgreSQL so deferred and domain constraint triggers are *proven* to reject
  bad writes (non-zero sums, zero postings, disallowed/over-cap refunds,
  cross-trip postings, non-zero-balance member leave, update/delete attempts,
  conditional revoke, restricted-role refunds and concurrent cap
  serialization).
- **E2E** — full HTTP round trips per event type plus rejection paths, auth
  recovery/refresh rotation, throttling, health checks, trip summary,
  deterministic ordering, and additive `refundedTotal` via Supertest.
- **Frontend** — Vitest + Testing Library for components, API/session handling,
  role/archived UI gating, permission and trip-summary helpers, shared
  share-resolution vectors, and jsdom axe scans; CSP header policies are tested
  in `frontend/src/lib/csp.test.ts`.
- **Visual regression & real-browser a11y (D8)** — Playwright Chromium with
  API-mocked fixtures covers 3 widths (390/820/1440) × 2 themes across 9 core
  pages, 2 modals, and the mobile More sheet (64 view states); the same matrix
  runs `@axe-core/playwright` WCAG scans (0 critical/serious). Baselines are
  stored per platform (`darwin/`, `linux/`);
  `.github/workflows/visual.yml` is manual-only and uploads report/diffs or
  regenerated Linux baselines as artifacts for a human-signed commit.
- **CI** — GitHub Actions runs lint, backend builds/tests, frontend
  tests/coverage/build, and bundle-size checks on pushes to `main` and manual
  `workflow_dispatch` (not pull requests). `.github/workflows/deploy.yml` runs
  owner migrations → Render API deploy → Vercel SPA deploy → live smoke journey
  on pushes to `main`/dispatch.
- **Manual QA** — live-stack and maintainer manual cases plus phase records are
  under [`docs/testing/`](docs/testing/README.md); the v1.1.0 launch checklist
  is [`docs/archive/testing/manual/phase-5/MANUAL_TEST_PLAN.md`](docs/archive/testing/manual/phase-5/MANUAL_TEST_PLAN.md).

## Repository layout

```
.
├── backend/
│   ├── src/
│   │   ├── auth/            JWT strategy, roles guard, refresh rotation, recovery
│   │   ├── config/          env validation and throttling configuration
│   │   ├── trips/           trips API (archive owner-only, read-only summary)
│   │   ├── members/         members API (leave requires zero balance)
│   │   ├── events/          business events (controller → service → repository)
│   │   ├── posting-engine/  pure accounting core — no Nest, no Prisma
│   │   ├── ledger/          read path: live balances, member ledger
│   │   ├── settlements/     settlement suggestion service (read-model only)
│   │   ├── demo-seed/       public demo seed logic (tested directly)
│   │   ├── health/          liveness/readiness endpoints
│   │   └── common/          Prisma service, filters, pagination
│   ├── prisma/
│   │   ├── schema.prisma
│   │   └── migrations/      invariants, auth/recovery, integrity triggers, read-path indexes
│   ├── scripts/             operational scripts (seed-demo.ts)
│   └── tests/               posting engine, service, trip summary, integration, e2e suites
├── frontend/
│   ├── e2e/                 Playwright visual regression + real-browser axe suites and baselines
│   └── src/
│       ├── api/             typed API client layer (Axios + auth interceptor + slow-request notice)
│       ├── a11y/            axe accessibility scans
│       ├── store/           Zustand (auth session, theme, UI state)
│       ├── hooks/           TanStack Query hooks (server state)
│       ├── lib/             formatting, chart, category, permission, share-vector, CSP helpers
│       ├── pages/           auth, trips, dashboard, expenses, balances, settle up, settings, ledger
│       └── components/      shared presentational components (incl. focus-trapped Modal, archived banner)
├── docs/
│   ├── README.md            documentation index
│   ├── DECISIONS.md         architecture decision records (D1–D8 + phase notes)
│   ├── CHANGELOG.md         release notes
│   ├── accounting/          accounting specification
│   ├── architecture/        system architecture and project context
│   ├── operations/          deployment, demo, and release runbooks
│   ├── planning/            timeline, hardening, redesign, and readiness plans
│   ├── assets/screenshots/  README screenshots captured from the live app
│   └── testing/             manual QA plans, reports, and phase records
├── .github/workflows/       CI (main push + manual dispatch), deploy, manual visual regression
└── pnpm-workspace.yaml
```

## Sign convention & vocabulary

- **Positive balance = should receive money. Negative balance = owes money.**
- Amounts are stored as integers in **minor units** (LKR: ×100).
- The UI never uses accounting vocabulary ("debit", "credit", "posting",
  "journal entry"). Users see: paid, owes, is owed, lent, borrowed, refunded,
  settled.
- `REPAYMENT` and `SETTLEMENT` share one posting implementation — the type is a
  label only, never branched on in accounting logic.

## Auth model

- **Access token** — short-lived JWT (`JWT_EXPIRES_IN`, default 15m) sent as
  `Authorization: Bearer`; carries the user id and email. Trip roles are
  resolved per request from the active `Member` row by `RolesGuard`.
- **Refresh token** — long-lived opaque token (`REFRESH_TOKEN_EXPIRES_IN`,
  default 30d) stored *hashed* (sha256) in the `RefreshToken` table. Refresh
  rotates atomically: the old token is revoked and linked to its replacement,
  and tokens carry a family id. Replaying a rotated token outside the grace
  window returns `401` and revokes the whole family; a duplicate replay within
  `REFRESH_REPLAY_GRACE_MS` (default `10000` ms) returns `401` without
  revoking the family so a winning concurrent refresh is preserved. Set it to
  `0` to revoke the family on every rotated-token replay. `POST /auth/logout`
  revokes the presented token server-side.
- **Recovery** — per-account security questions; verification requires all
  stored answers, and single-use password-reset tokens are hashed and consumed
  atomically. The accepted recovery/lookup enumeration trade-off and full
  token-storage/CSP notes are in [`SECURITY.md`](SECURITY.md).
- The frontend keeps tokens in `localStorage`, retries failed requests once
  after a single-flight refresh, and logs out when refresh fails; public
  recovery endpoints are exempt from the session-expiry redirect. Emails are
  normalized (`trim().toLowerCase()`) at the boundary, so `ALICE@x.com` and
  `alice@x.com` are the same account.

## Roadmap status

**v1.1.0 is deployed live** (2026-12-17) on top of the **v1.0.0** production
release (deployed 2026-08-03): SPA on Vercel, API on Render, PostgreSQL on
Neon, deployed through the pipeline. See
[`CHANGELOG.md`](CHANGELOG.md) for the release notes.

v1.1.0 delivered on top of v1.0.0:

- **Ledger & integrity** — refund-integrity enforcement (allowed
  `SHARED_EXPENSE`/`LOAN` sources, per-refund and cumulative caps, cross-trip
  posting guards, D5), leave-at-non-zero balance guard, append-only ledger
  triggers plus conditional `app_runtime` privilege revoke (D1),
  `BalanceSnapshot` removal (D2), archived-trip read-only and `SETTLED` removal
  (D4), and the refund-trigger advisory-lock launch hotfix.
- **Auth & security** — security-question account recovery (D6), silent token
  refresh with token families/replay grace, production auth rate limiting,
  strict identical CSP on Vercel and nginx, Sentry error reporting enabled
  (L-1).
- **Product & UX** — Node 24 runtime (D3), cold-start notice (L-2), public
  read-only demo account and seed tooling (L-3), archive/leave/refund/adjustment
  UI, read-only trip summary, Paper & Copper / Night Teal theme work, plus the
  Vercel SPA fallback rewrite launch hotfix.
- **Quality** — visual regression (Playwright Tier 1) and real-browser axe
  accessibility suites (D8), test-vector sharing, and the Phase 1–5 planning,
  decisions, operations, and manual QA records.

Maintainer real-device/screen-reader checks and post-release follow-ups are
tracked honestly in the
[Phase 5 manual test report](docs/archive/testing/manual/phase-5/MANUAL_TEST_REPORT.md)
and [`FIX_PLAN.md`](docs/archive/testing/manual/phase-5/FIX_PLAN.md). Historical
implementation records:
[`PRODUCTION_HARDENING.md`](docs/archive/planning/PRODUCTION_HARDENING.md),
[`DEVELOPMENT_TIMELINE.md`](docs/archive/planning/DEVELOPMENT_TIMELINE.md),
[`PHASE3_PRODUCT_SURFACE_PLAN.md`](docs/archive/planning/PHASE3_PRODUCT_SURFACE_PLAN.md),
[`PHASE4_FRONTEND_FINISH_PLAN.md`](docs/archive/planning/PHASE4_FRONTEND_FINISH_PLAN.md),
and
[`PHASE5_LAUNCH_READINESS_PLAN.md`](docs/archive/planning/PHASE5_LAUNCH_READINESS_PLAN.md).

## Documentation

- [Documentation index](docs/README.md)
- [Accounting specification](docs/accounting/ACCOUNTING.md)
- [System architecture](docs/architecture/ARCHITECTURE.md) · [Project context](docs/architecture/PROJECT_CONTEXT.md)
- [Decisions (ADR)](docs/DECISIONS.md)
- [Deployment runbook](docs/operations/DEPLOYMENT.md) · [Public demo runbook](docs/operations/DEMO.md) · [Release checklist](docs/operations/RELEASE_CHECKLIST.md)
- [Testing documentation](docs/testing/README.md) · [Phase 5 manual test plan](docs/archive/testing/manual/phase-5/MANUAL_TEST_PLAN.md)
- [Security policy](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)

## License

Private — this project is not published.
