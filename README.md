# Tally

**Live production:** [tally-spa.vercel.app](https://tally-spa.vercel.app) · [tally-api-f95d.onrender.com](https://tally-api-f95d.onrender.com/health)

[![CI](https://github.com/Hirushikanth/Tally/actions/workflows/ci.yml/badge.svg)](https://github.com/Hirushikanth/Tally/actions/workflows/ci.yml)

A ledger-based collaborative expense management platform for trips, roommates, and groups — built on real accounting principles, not ad-hoc splitting math.

> **Guiding principle:** *A ledger never lies.* Every financial answer the app ever shows is traceable back to the transactions that produced it.

## What Tally does

- Every financial fact enters as an immutable **Business Event** — shared expense, loan, repayment, settlement, refund, or adjustment. Nothing is ever edited or deleted; mistakes are corrected by appending a new event that nets out the error, so both the mistake and the fix stay visible forever.
- A single unified, append-only **journal** (`Posting` table) per trip is the one source of truth. Balances, ledger views, and settlement suggestions are all *derived* from it — never stored as independent truth.
- Invariants are enforced at the **database level**, not just in application code:
  - postings for every event sum to exactly **zero** (deferred constraint trigger)
  - every event has **≥ 1 posting** (deferred constraint trigger)
  - a `REFUND` must reference a real prior event (`refundOfId` CHECK constraint)
  - `Posting` / `BusinessEvent` rows are **append-only** (`BEFORE UPDATE OR DELETE` triggers; `UPDATE`/`DELETE` also conditionally revoked from `app_runtime` when present as defense in depth)
- Debt simplification is a **read-only suggestion** (minimal-transfers algorithm) — it becomes a real ledger entry only when you record an actual settlement.
- `REPAYMENT` and `SETTLEMENT` share one posting implementation; the type is a label only, never branched on in accounting logic.
- Two themes built with a custom CSS design system (semantic tokens, no CSS framework): **Paper & Copper** (light) and **Night Teal** (dark), with glass cards, copper = owes / teal = is owed, self-hosted Bricolage Grotesque / Spline Sans Mono fonts, CSS keyframe motion, and a responsive mobile layout. See [`FRONTEND_REDESIGN.md`](docs/planning/FRONTEND_REDESIGN.md).

## Tech stack

| Layer | Choice |
|---|---|
| Database | PostgreSQL (Neon) |
| ORM | Prisma |
| Backend | Node.js + TypeScript + NestJS |
| Frontend | React 19 + Vite + TypeScript (custom CSS design system) |
| Client state | Zustand (UI state) + TanStack Query (server state) |
| Auth | JWT access + rotating hashed refresh tokens (reuse detection, replay grace); security-question recovery (passport-jwt, bcrypt) |
| Animations | CSS keyframe animations (`prefers-reduced-motion` aware) |
| Error reporting | Sentry (optional — no-op without a DSN) |

## Architecture

Strict one-directional layering, designed so the accounting core is testable in complete isolation:

```
Controllers → Application Services → Posting Engine (pure) → Repository (Prisma) → PostgreSQL
```

- **Posting Engine** (`backend/src/posting-engine/`) — pure functions, no Nest decorators, no Prisma, no side effects. One function per event type, all funneled through a shared zero-sum guard. Extractable into its own package with zero code changes.
- **Repository** — `EventsRepository` is the only place event/posting **writes** go through Prisma; it persists `BusinessEvent` + `Posting[]` in one atomic `$transaction`. Other services use `PrismaService` directly for reads, lookups, and non-event persistence.
- **Metadata isolation** — `category`, `notes`, and `attachments` are split off at the Service boundary and never reach the Posting Engine.

See [`ACCOUNTING.md`](docs/accounting/ACCOUNTING.md) (the accounting constitution), [`ARCHITECTURE.md`](docs/architecture/ARCHITECTURE.md), and [`PROJECT_CONTEXT.md`](docs/architecture/PROJECT_CONTEXT.md) for the full design. [`DEVELOPMENT_TIMELINE.md`](docs/planning/DEVELOPMENT_TIMELINE.md) is a historical implementation record. All project documentation is indexed in [`docs/README.md`](docs/README.md); manual QA records are indexed in [`docs/testing/README.md`](docs/testing/README.md).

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
│   │   ├── health/          liveness/readiness endpoints
│   │   └── common/          Prisma service, filters, pagination
│   ├── prisma/
│   │   ├── schema.prisma
│   │   └── migrations/      invariants, auth/recovery, integrity triggers, read-path indexes
│   └── tests/               posting engine, service, trip summary, integration, e2e suites
├── frontend/
│   └── src/
│       ├── api/             typed API client layer (Axios + auth interceptor)
│       ├── a11y/            axe accessibility scans
│       ├── store/           Zustand (auth session, theme, UI state)
│       ├── hooks/           TanStack Query hooks (server state)
│       ├── lib/             formatting, chart, category, permission, share-vector, CSP helpers
│       ├── pages/           auth, trips, dashboard, expenses, balances, settle up, settings, ledger
│       └── components/      shared presentational components (incl. focus-trapped Modal, archived banner)
├── docs/
│   ├── README.md            documentation index
│   ├── DECISIONS.md         architecture decision records
│   ├── accounting/          accounting specification
│   ├── architecture/        system architecture and project context
│   ├── operations/          deployment and release runbooks
│   ├── planning/            timeline, hardening, redesign, and readiness plans
│   └── testing/             manual QA plans, reports, and phase records
├── .github/workflows/       CI (main push + manual dispatch) and production deploy
└── pnpm-workspace.yaml
```

## Prerequisites

- Node.js 24 (`.nvmrc` is committed; CI runs on 24)
- [pnpm](https://pnpm.io) 10 (`corepack enable`; the `packageManager` field pins the version)
- PostgreSQL 16 (local, or a Neon free-tier project)

## Setup

### 1. Database

Local Postgres (recommended for development):

```bash
brew install postgresql@16
brew services start postgresql@16
createdb tally_dev
```

Or use a [Neon](https://neon.tech) free-tier project and copy its connection string.

### 2. Environment

```bash
cp backend/.env.example backend/.env
# Set DATABASE_URL (and a JWT_SECRET for auth) in backend/.env
```

`.env.example` documents optional settings and defaults, including token
lifetimes, `REFRESH_REPLAY_GRACE_MS`, and the Sentry DSN. `.env` files are
git-ignored; never commit real credentials.

### 3. Install & migrate

```bash
pnpm install
pnpm --filter backend exec prisma generate
pnpm --filter backend exec prisma migrate deploy
```

`prisma migrate deploy` applies the full migration history. The deferred
zero-sum / ≥1-posting / refund-reference triggers are installed by
`..._enforce_invariants`, and later migrations enforce member leave-zero
balances, archived-trip read-only behavior, refund source/cumulative caps and
cross-trip guards, refresh-token families, read-path indexes for deterministic
event/ledger ordering, and the conditional revoke. The
conditional migration revokes `UPDATE`/`DELETE` on `Posting` and `BusinessEvent`
from `app_runtime` when that role exists; if absent it no-ops. Triggers remain
the guaranteed enforcement, including for owner/superuser connections.

> **Neon note:** create a separate restricted `app_runtime` role (distinct from the project owner) for `DATABASE_URL` so the conditional `REVOKE UPDATE, DELETE` adds defense in depth. The append-only triggers enforce immutability regardless of role, but owner connections bypass privilege revokes. Run the D1 role/grant check (`\du`, `\dp "Posting"`, `\dp "BusinessEvent"`) at deploy time.

### 4. Run

```bash
pnpm dev            # backend (:3000) + frontend (:5173) concurrently
# or separately:
pnpm dev:backend
pnpm dev:frontend
```

Open http://localhost:5173, register an account (with recovery questions), create a trip, and start recording. The frontend proxies `/api` to `localhost:3000` (Vite dev proxy).

## Scripts

| Command | Description |
|---|---|
| `pnpm dev` | Run backend + frontend in watch mode |
| `pnpm dev:backend` / `pnpm dev:frontend` | Run one side only |
| `pnpm lint` | Lint all packages (ESLint backend, oxlint frontend) |
| `pnpm test` | All package tests: backend posting engine + integration + e2e (requires Postgres) and frontend Vitest suite |
| `pnpm --filter backend test:posting-engine` | Pure unit tests for the accounting core — no DB, no mocks |
| `pnpm --filter backend test:integration` | Repository/integrity tests against real Postgres (triggers verified) |
| `pnpm --filter backend test:e2e` | HTTP round-trip tests |
| `pnpm --filter frontend test` | Frontend Vitest suite (components, API client, a11y) |
| `pnpm --filter backend build` | Build backend (Nest) |
| `pnpm --filter frontend build` | Build frontend (tsc + Vite) |

## Testing strategy

- **Posting Engine** — pure, table-driven unit tests with no mocks and no DB (`tests/posting-engine.spec.ts`), mapping to the accounting validation checklist (every event sums to zero, ≥1 posting per event, refund requires a source); valid share-resolution cases come from `docs/testing/vectors/share-resolution.json`, shared with the frontend suite.
- **Repository / integration** — deliberately **not mocked**: they hit a real Postgres so the deferred and domain constraint triggers are *proven* to reject bad writes (non-zero sums, zero postings, disallowed/over-cap refunds, cross-trip postings, non-zero-balance member leave, update/delete attempts, conditional revoke).
- **E2E** — full HTTP round trips per event type plus rejection paths, auth recovery/refresh rotation, throttling, health checks, trip summary, deterministic ordering, and additive `refundedTotal` via Supertest.
- **Frontend** — Vitest + Testing Library for components, API/session handling, role/archived UI gating, permission and trip-summary helpers, shared share-resolution vectors, and axe accessibility scans; CSP header policies are tested in `frontend/src/lib/csp.test.ts`.
- **CI** — GitHub Actions runs lint, backend build/tests, frontend tests/coverage/build, and bundle-size checks on pushes to `main` and manual dispatch against a test Postgres service.

## Sign convention & vocabulary

- **Positive balance = should receive money. Negative balance = owes money.**
- Amounts are stored as integers in **minor units** (LKR: ×100).
- The UI never uses accounting vocabulary ("debit", "credit", "posting", "journal entry"). Users see: paid, owes, is owed, lent, borrowed, refunded, settled.
- `REPAYMENT` and `SETTLEMENT` share one posting implementation — the type is a label only, never branched on in accounting logic.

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

Implemented: Phases 0–8 of the build timeline, the production hardening pass
(H1–H11: secrets/config validation, security headers, rate limiting, error
standardization, pino logging, health checks, auth hardening, pagination,
strict frontend TS, error boundaries, tests, a11y, performance, Docker +
Render/Vercel/Neon deployment, ops/observability/backups/release checklist),
and the **v1.1 Phase 1 remediation in code** (D1–D6: append-only triggers plus
conditional `app_runtime` revoke, balance-cache removal, Node 24, archived-trip
read-only with `SETTLED` removed, refund source/cumulative caps, security
recovery, rotating refresh-token reuse detection with replay grace, CSP, and
production-only throttling). Local Phase 1 manual verification passed on
2026-12-16 against a local stack (not live production checks). **Phase 2
documentation reconciliation** (D1–D7 ADRs, current-behavior docs, v1.1.0
release checklist, and tracked manual QA records) is complete on
`docs/phase2-documentation-reconciliation`, pending merge. **Phase 3 product
surface** (archive/leave UI and archived read-only guard, refund and adjustment
modals, deterministic event/ledger ordering with read-path indexes, read-only
trip-summary endpoint and dashboard adoption, shared share-resolution vectors)
is implemented locally on `feat/phase3-product-surface`; its automated
verification gate passed locally on 2026-12-16, but changes are not yet
committed, and manual browser smoke and live deployment checks were not
performed. See [`PRODUCTION_HARDENING.md`](docs/planning/PRODUCTION_HARDENING.md)
for the hardening record,
[`PHASE3_PRODUCT_SURFACE_PLAN.md`](docs/planning/PHASE3_PRODUCT_SURFACE_PLAN.md)
for the Phase 3 record, [`SECURITY.md`](SECURITY.md) for security posture, and
[`DEPLOYMENT.md`](docs/operations/DEPLOYMENT.md) for the deploy runbook.

- Foundation, Posting Engine, persistence layer with DB-enforced invariants
- Auth (JWT access + rotating refresh tokens with reuse detection/replay grace,
  security-question recovery), Trips/Members APIs, all six Business Event types
- Read path: live balances, member ledger, settlement suggestions
- Frontend features: expense/loan/payment/refund/adjustment forms, dashboard,
  balances, settle up, ledger view, settings
- Visual design: Paper & Copper (light) / Night Teal (dark) custom CSS themes,
  self-hosted fonts, responsive mobile layout, reduced-motion-aware CSS
  animations ([`FRONTEND_REDESIGN.md`](docs/planning/FRONTEND_REDESIGN.md))
- Deployment: Docker compose (self-host), Render API + Vercel SPA + Neon
  Postgres with CI/CD, live smoke test
- Ops: Optional Sentry error reporting, backup runbook, release checklist

A `v1.0.0` release is deployed and live (SPA on Vercel, API on Render, Postgres
on Neon); see [`DEPLOYMENT.md`](docs/operations/DEPLOYMENT.md) for the runbook.

Remaining:

- Merge the Phase 2 documentation reconciliation branch into `main`
- Phase 3 product surface: commit, manual browser smoke, and live/release
  verification (implementation and local automated checks are complete on
  `feat/phase3-product-surface`; see
  [`PHASE3_PRODUCT_SURFACE_PLAN.md`](docs/planning/PHASE3_PRODUCT_SURFACE_PLAN.md))
- Phase 4 frontend finish (accessibility pass, visual regression, polish)
- Phase 5 launch/live QA per [`RELEASE_CHECKLIST.md`](docs/operations/RELEASE_CHECKLIST.md):
  release sign-off, live manual browser/a11y/reduced-motion QA, Neon
  backup/restore drill, production role/grant verification, and Sentry
  verification if enabled

## License

Private — this project is not published.
