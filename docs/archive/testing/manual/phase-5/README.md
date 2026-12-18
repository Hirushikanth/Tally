# Manual Testing — Tally Phase 5 (Launch Readiness)

Artifacts for the Phase 5 launch readiness phase: the v1.1.0 release
verification of Tally against the deployed stack (SPA on Vercel, API on Render,
PostgreSQL on Neon), plus the maintainer screen-reader and real-device checks
folded into this phase's sign-off (L-5). All results recorded in this folder
are **local** baseline evidence or **pending** live verification unless a row
explicitly states it was run against the deployed stack.

## Status

- **Plan:** created 2026-12-17 (WP0); case catalogue from Appendix A of the
  [Phase 5 Launch Readiness Plan](../../../planning/PHASE5_LAUNCH_READINESS_PLAN.md).
- **Baseline (WP0):** local gate suite executed 2026-12-17 under Node 24 —
  all recorded gates green; local Docker Compose smoke green. **These are
  local results, not live verification.**
- **Live verification (WP3–WP4):** v1.1.0 deployed 2026-12-17 (deploy run
  [50113489192](https://github.com/Hirushikanth/Tally/actions/runs/50113489192)).
  Automated live API/security cases LQ-01–LQ-06 and the API halves of
  LQ-08/LQ-09/LQ-10 PASS. Live UI journey (Edge on macOS, 18:21–18:50 UTC):
  LQ-09, LQ-10 (browser half), LQ-11, LQ-12, LQ-14, LQ-15, LQ-16 PASS;
  **LQ-08 FAIL** — deep-link reload returns Vercel `404 NOT_FOUND`
  (open launch-blocking finding); LQ-13 notice not observed after a ~16 min
  idle attempt (request chain ~6.4 s < 8 s); LQ-07, LOCAL-only LQ-17 and
  maintainer cases remain PENDING. See the "Live UI journey + Sentry check"
  section below and [MANUAL_TEST_REPORT.md](MANUAL_TEST_REPORT.md).
- **Final deploy + deep-link re-verification (2026-12-17/18):** final deploy
  run [50134631637](https://github.com/Hirushikanth/Tally/actions/runs/50134631637)
  on `main` @ `749e58a` (PR #47, SPA fallback rewrite) — **SUCCESS**
  (migration no-op, Render live, Vercel aliased, smoke passed, CI run
  [50134631660](https://github.com/Hirushikanth/Tally/actions/runs/50134631660)
  SUCCESS). Non-root SPA routes return 200 `index.html` and Edge deep-link
  reloads on `/trips`, `/trips/cmxrunn0k0008czg8jkyxzxii` and nested routes
  reload in place; **LQ-08 is now PASS**. LQ-13 did not trigger naturally
  (no notice observed) and remains PENDING. See "Final deploy + deep-link
  re-verification (2026-12-17/18)" below.
- **Maintainer human checks (WP3 Stage C / L-5):** SR-01–SR-05, VC-07/VC-09,
  VC-08 and N-07 confirmation are **DEFERRED at v1.1.0 sign-off** (owner:
  maintainer; to complete before v1.1.1 planning begins), not ticked as passes.
- **Release sign-off (2026-12-18):** v1.1.0 tagged `v1.1.0` @ `749e58a` and
  [GitHub release](https://github.com/Hirushikanth/Tally/releases/tag/v1.1.0)
  published (2026-12-17);
  [RELEASE_CHECKLIST.md](../../../../operations/RELEASE_CHECKLIST.md) signed off
  2026-12-18 with the L-5 human checks **DEFERRED** (owner: maintainer;
  before v1.1.1 planning), LQ-07/LQ-13/LQ-17 pending, and three accepted
  advisory exceptions (`zod`, `deepmerge-ts`, `effect`). See the checklist's
  "Exceptions / deferred at sign-off" block and the
  [Phase 5 completion record](../../../planning/PHASE5_LAUNCH_READINESS_PLAN.md#completion-record-2026-12-18).

## Baseline (2026-12-17)

Environment: macOS (darwin), Node **v24.22.1** (`.nvmrc` = 24, `nvm use`),
pnpm **10.33.2**, local PostgreSQL 16 on `localhost:5432` (`tally_dev`).
Branch `feat/phase5-launch-readiness` created from `Dev` at `1507279`
(matching `origin/Dev`).

> Working-tree note: before branching, `Dev` at `1507279` matched
> `origin/Dev`, but the working tree carried pre-existing uncommitted changes
> from the planning step (`docs/README.md` modified and
> `docs/planning/PHASE5_LAUNCH_READINESS_PLAN.md` untracked). WP0 left those
> untouched and staged only `docs/testing/manual/phase-5/`.

| Gate | Result |
|---|---|
| `pnpm install --frozen-lockfile` | pass — lockfile up to date; no install changes. (Informational pnpm warning: ignored build script for `unrs-resolver@1.12.2`.) |
| `pnpm lint` | pass — backend ESLint and frontend oxlint |
| Backend posting-engine (`pnpm --filter backend test:posting-engine`) | **7 suites / 104 tests passed** |
| Backend integration (`pnpm --filter backend test:integration`) | **4 suites / 85 tests passed** (real local PostgreSQL) |
| Backend e2e (`pnpm --filter backend test:e2e`) | **5 suites / 59 tests passed** (real local PostgreSQL) |
| Backend total | **16 suites / 248 tests passed** |
| Monorepo `pnpm test` | pass — backend all suites plus frontend **54 files / 397 tests passed** |
| `pnpm --filter frontend test:coverage` | **54 files / 397 tests passed**; coverage **94.2% statements / 89.89% branches / 97.16% functions / 96.61% lines** (thresholds 40/40/40/30) |
| `pnpm --filter frontend build` | pass (`tsc -b && vite build`, 72 asset files incl. 30 JS chunks) |
| `pnpm --filter frontend check:bundle` | pass — **550 kB raw** printed (562,728 bytes = 549.54 KiB; warn >550 kB, fail >700 kB; `[ok]`) and **103.4 kB gzip** initial load (warn >130 kB, fail >160 kB) |
| `pnpm --filter frontend e2e` (Playwright) | **128 passed, 16 skipped** (26.8 s) on macOS against committed `darwin/` baselines |
| `pnpm --filter backend exec prisma migrate status` | pass — **13 migrations found**, database schema up to date (`tally_dev`) |
| Local Docker Compose smoke (`docker compose up --build -d`) | **pass** — images built, db/backend/frontend healthy; `GET /api/health` → 200 `{"status":"ok"}`; `GET /api/health/ready` → 200 with `database: up`; SPA HTML served at `/`; identical strict `Content-Security-Policy` returned on `/`, `/theme-init.js`, and hashed asset `/assets/index-CxxrWjf_.js` (200). Stack stopped with `docker compose down`. |

Notes:

- Bundle raw is within ~0.5 KiB of the 550 kB warning line — WP1 must keep its
  addition tiny and re-check.
- No live (Vercel/Render/Neon) check was executed in WP0; the live stack still
  runs v1.0.0, and production verification is WP3–WP4.

## WP1 — cold-start notice (2026-12-17)

Implemented L-2 ("message + document, no warm-up automation"): a slow-request
notice for Render free-tier cold starts, plus the
[Cold starts (free tier)](../../../../operations/DEPLOYMENT.md#cold-starts-free-tier)
subsection in `DEPLOYMENT.md`.

**Design notes**

- `frontend/src/api/client.ts`: `SLOW_REQUEST_THRESHOLD_MS = 8000`; the request
  interceptor starts a per-request timer on the Axios config, and the
  response/error interceptors clear it and decrement the slow-request count.
  The notice is added only on the 0 → 1 slow transition and removed when the
  last slow request settles (or errors); no timers remain after completion.
- The notice reuses the existing `ui.store` toast UI state with a new
  dismiss-only `slow` toast type (no auto-dismiss timer), rendered by the
  existing `ToastContainer` at the bottom centre of `AppShell`. Reusing the
  toast container's `role="status"`, 44 px dismiss button, and styling kept the
  bundle under the 550 KiB raw warn line; `AppShell.tsx`/`AppShell.css` and the
  separate notice component were replaced by this integrated approach.
- Copy: *"Tally's free server may be waking up — this can take up to a minute.
  Hang tight or try again shortly."* (no accounting vocabulary). The notice is
  not a modal, traps no focus, does not block interaction, and uses only
  semantic tokens (`.toast.slow` in `index.css`: `--acc`, `--radius-lg`). No new
  animation was added; the existing global `prefers-reduced-motion` rule covers
  the shared toast entrance.
- Tests: 4 interceptor tests in `client.test.ts` (fake timers: shows only after
  threshold, stays until last slow request settles, clears on error, fast
  requests never show/leak timers) and 1 notice render/accessible-name/dismiss
  test in `ToastContainer.test.tsx`; `AppShell.test.tsx` remains unchanged and
  green.

| Gate (local, Node v24.22.1) | Result |
|---|---|
| `pnpm lint` | pass — backend ESLint and frontend oxlint |
| `pnpm --filter frontend test` | **54 files / 402 tests passed** (+5 tests) |
| `pnpm --filter frontend test:coverage` | **402 passed**; coverage 94.2% statements / 89.89% branches / 97.16% functions / 96.61% lines (thresholds 40/40/40/30) |
| `pnpm --filter frontend build` | pass (`tsc -b && vite build`) |
| `pnpm --filter frontend check:bundle` | **pass `[ok]`** — total JS raw **563,187 B = 549.99 KiB** (printed 550 kB; under the 550 KiB / 563,200 B warn line by 13 B; fail >700 kB) and initial-load gzip **104.1 kB** (warn >130 kB, fail >160 kB) |
| `pnpm --filter frontend e2e` (Playwright) | **128 passed, 16 skipped** (26.5 s); no visual diffs, baselines unchanged (notice renders nothing when mocked API requests complete quickly) |

## WP2 — demo seed (2026-12-17)

Implemented L-3: a seeded public **read-only** demo account and runbook.
Production seeding was **not** run (it belongs to WP3 after deploy); all
evidence below is local.

**Design notes**

- `backend/src/demo-seed/seed-demo.ts` (importable, tested directly) and
  `backend/scripts/seed-demo.ts` (thin CLI; `pnpm --filter backend seed:demo`,
  `--recreate` for an additive reset). Defaults: `demo@tally.app` /
  `DemoOnly2026` (public, non-production by design, documented in
  [docs/operations/DEMO.md](../../../../operations/DEMO.md)).
- `tsx` added as a backend **devDependency** (`seed:demo` script) because Node
  24 native type stripping failed on the posting engine's extensionless imports
  (`ERR_MODULE_NOT_FOUND`); no runtime dependency added. ESLint now also lints
  `backend/scripts/`; `tsconfig.build.json` excludes `scripts` so `dist/main.js`
  is unchanged.
- Demo user is created with bcrypt (12 rounds) and two bcrypt-hashed security
  questions (answers public in DEMO.md so a changed password is recoverable);
  4 stand-in users get random unpublished passwords and mixed roles
  ADMIN/MEMBER/MEMBER/VIEWER (demo user is OWNER).
- Every posting is computed by the pure posting-engine functions
  (`computeSharedExpensePostings` ×4 — multi-payer EQUAL and PERCENTAGE,
  `computeLoanPostings`, `computeCashMovementPostings` ×2 for repayment and
  settlement, `computeRefundPostings`, `computeAdjustmentPostings`) and saved
  through an atomic `BusinessEvent` + `Posting[]` transaction mirroring
  `EventsRepository.saveEvent`, inside one seed transaction; the whole seed
  rolls back on any invariant failure. Trip is archived (`ARCHIVED`) at the end.
- Trip `Kandy Weekend — demo` (LKR), 5 members, 9 events covering all six event
  types and 4 categories (Food/Stay/Transport/Activities). Final balances
  (minor units): Demo User (OWNER) **−1,720,000**; Nimal (ADMIN) **+480,000**;
  Amaya (MEMBER) **+1,240,000**; Kasun (MEMBER) **0**; Tharindu (VIEWER)
  **0** — 3 non-zero members, both owes and is owed present, 2 settle-up
  suggestions.
- Re-run is a no-op (no new rows); `--recreate` seeds a new dated archived trip
  (e.g. `(Dec 2026)`) without touching earlier trips. No `UPDATE`/`DELETE` on
  `Posting`/`BusinessEvent` is ever attempted.
- Docs: new [DEMO.md](../../../../operations/DEMO.md), linked from
  `docs/README.md`, `DEPLOYMENT.md`, and a "Public demo account (L-3)" note
  under accepted trade-offs in `SECURITY.md`.
- Test-infra note: `backend/test/jest-e2e.json` `testTimeout` raised from the
  Jest default 5 s to 30 s — e2e `beforeEach` fixtures register 5 bcrypt-12
  accounts (~5+ s on this machine), which made the baseline e2e suite time out
  before any assertion.

**Local seed run (`tally_dev`, verified via SQL)**

`pnpm --filter backend seed:demo` seeded trip
`Kandy Weekend — demo` (`cmxrsomw50008czgn2udsk4fp`) — ARCHIVED, LKR, 5
members, 9 events; SQL verified per-trip posting sum **0**, the five balances
above, event type counts (4 SHARED_EXPENSE, 1 LOAN, 1 REPAYMENT, 1 REFUND,
1 SETTLEMENT, 1 ADJUSTMENT), 4 shared-expense categories, and refund
**450,000 ≤ source 1,800,000**. A second run printed the no-op report and
left one demo trip.

| Gate (local, Node v24.22.1) | Result |
|---|---|
| `pnpm lint` | pass — backend ESLint (incl. `scripts/`) and frontend oxlint |
| `pnpm --filter backend test` | **17 suites / 251 tests passed** — posting-engine 7/104, integration 5 suites/**88 tests** (incl. new `demo-seed.integration-spec.ts`, 3 tests), e2e 5/59 |
| `pnpm --filter backend build` | pass (`nest build`; `dist/main.js` intact) |
| `pnpm --filter frontend test` | **54 files / 402 tests passed** (frontend untouched) |

## WP3 Stage A — pre-deploy evidence (2026-12-17)

Preparation for the Stage A pre-deploy gates in the
[Phase 5 plan](../../../planning/PHASE5_LAUNCH_READINESS_PLAN.md), on branch
`feat/phase5-release-prep` from `Dev` @ `9ee0db3` (Node v24.22.1). Local
command evidence only; no live dashboard was touched, nothing was deployed,
and no config file was changed.

### Production-data audit (A1–A4)

Maintainer executed audit queries A1–A4 against production Neon via the Neon
SQL editor on 2026-12-17 and reported successful execution; no violating rows
were surfaced.

> **Honesty note:** raw query outputs were not captured as artifacts; evidence
> strength is maintainer-reported.

### `pnpm audit --prod`

**Findings (recorded honestly; no fixes attempted in this WP):**

```text
47 vulnerabilities found
Severity: 3 low | 16 moderate | 27 high | 1 critical
```

`pnpm audit --prod` exited 1 (288 production dependencies audited). This does
**not** match the RELEASE_CHECKLIST §5 expectation that `pnpm audit --prod`
reports no known vulnerabilities — the gate remains unsatisfied and should be
triaged separately (dependency upgrades belong outside this WP). Flagged
advisory groups include: `proxy-addr` (1 critical,
`backend>@nestjs/platform-express>express>proxy-addr`); `fast-uri` (multiple
high/moderate/low, `frontend>@hookform/resolvers>ajv>fast-uri`); `multer`
(multiple high/moderate/low, `backend>@nestjs/platform-express>multer`);
`axios` (multiple high/moderate, `frontend>axios`); `react-router` (multiple
high/moderate, `frontend>react-router`); `qs` (moderate,
`backend>@nestjs/platform-express>express>qs`); plus high advisories in
`deepmerge-ts` (`backend>prisma>@prisma/config>deepmerge-ts`),
`follow-redirects`, `zod`, `body-parser`, and `effect`, and moderate in
`semver` (`backend>@nestjs/jwt>jsonwebtoken>semver`).

### Deploy config verification (read-only)

No mismatches with RELEASE_CHECKLIST §1 were found; no config files were
modified.

- **`render.yaml`: pass.** `NODE_ENV=production` set; `CORS_ORIGINS` and
  `FRONTEND_URL` both `https://tally-spa.vercel.app` (matches the SPA origin);
  `PORT=3000` and `LOG_LEVEL=info`; `DATABASE_URL` and `JWT_SECRET` declared as
  secrets (`sync: false`); `SENTRY_DSN` declared as an optional secret
  (`sync: false`, comment: "optional; omit to disable Sentry error reporting").
  Observations only (not checklist mismatches): `autoDeploy: true` is set for
  the Render service, and `DATABASE_URL_OWNER` is intentionally not in this
  blueprint (it is a GitHub Actions deploy secret used for migrations).
- **`frontend/vercel.json`: pass.** Strict CSP present (same policy as nginx),
  including `connect-src 'self'` plus `https://*.ingest.sentry.io`,
  `https://*.ingest.us.sentry.io`, `https://*.ingest.de.sentry.io`, and
  `https://*.ingest.eu.sentry.io`; `/api/:path*` rewrite destination is
  `https://tally-api-f95d.onrender.com/:path*`.
- **`frontend/nginx/default.conf.template`: pass.** Identical strict CSP
  repeated with `always` on all three SPA locations (hashed assets, static
  files, SPA fallback), with `Cache-Control` preserved on each.
- **CSP parity test: pass.** `pnpm --filter frontend exec vitest run
  src/lib/csp.test.ts` → **1 file / 3 tests passed**. (The broader
  `pnpm --filter frontend test -- src/lib/csp.test.ts` invocation ran the full
  frontend suite: 54 files / 402 tests passed, including `csp.test.ts`.)
- **`.github/workflows/deploy.yml`: pass.** Triggers on push to `main` and
  `workflow_dispatch`; step order is checkout → secrets-check → pnpm/Node 24 →
  frozen install → owner `prisma migrate deploy` (using `DATABASE_URL_OWNER`) →
  Render deploy trigger → wait for Render `live` → wait for API `/health` →
  Vercel `--prod` deploy → live smoke journey (register → trip → shared expense
  → balances). Secrets referenced: `DATABASE_URL_OWNER`, `RENDER_API_KEY`,
  `RENDER_SERVICE_ID`, `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`,
  and `API_URL`. Observation only: the secrets-check guard tests
  `RENDER_API_KEY`, `RENDER_SERVICE_ID`, `DATABASE_URL_OWNER`, and `API_URL`
  but not the Vercel secrets, so a missing Vercel secret would fail at the
  Vercel step rather than skip the deploy.

### Sentry + dashboard environment (2026-12-17, maintainer-assisted browser session)

- **Complete (decision L-1).** Sentry org `tally-rz` signed in via maintainer
  handoff (Microsoft Edge via the browse pairing); projects `tally-api`
  (NestJS platform) and `tally-spa` (React) created with default settings, and
  each project's DSN obtained from Settings → Client Keys.
- **Render (`tally-api`):** `SENTRY_DSN` set via Save only (no restart, no
  deploy). Verified existing values, no changes needed: `NODE_ENV=production`,
  `CORS_ORIGINS=https://tally-spa.vercel.app`,
  `FRONTEND_URL=https://tally-spa.vercel.app`.
- **Vercel (`tally-spa`):** `VITE_SENTRY_DSN` added restricted to the
  **Production** environment only (Preview/Development unchecked), saved as a
  Config variable (Vercel blocks `VITE_`-prefixed values as Secret because
  they are browser-public — correct behavior). No redeploy triggered; the
  value takes effect at the release build, which is the intended point.
- **CSP:** both `frontend/vercel.json` and
  `frontend/nginx/default.conf.template` already include
  `https://*.ingest.us.sentry.io` in `connect-src`; no change needed.
- **Boot-event verification** happens post-deploy in Stage C; DSN values are
  client-public and are intentionally recorded only in the dashboards, not in
  this repo.

## Stage A — dependency security patch (2026-12-17)

Follow-up to the WP3 Stage A audit triage, executed locally on branch
`feat/phase5-release-prep` @ `2a771af` (Node v24.22.1, pnpm 10.33.2). No
deploys, no config changes, no major bumps.

**Bumped (old → new, from `pnpm-lock.yaml` diff)**

| Package | Old → New | Via |
|---|---|---|
| `axios` | `1.19.0` → `1.22.0` | `pnpm --filter frontend update axios react-router` (direct range `^1.9.0` → `^1.22.0`) |
| `react-router` | `8.3.0` → `8.5.5` | same command (direct range `^8.3.0` → `^8.5.5`) |
| `@nestjs/platform-express` | `11.1.28` → `11.2.14` | `pnpm --filter backend update @nestjs/platform-express` (direct range `^11.0.1` → `^11.2.14`) |
| `multer` | `2.2.0` → `2.5.0` | transitive of `@nestjs/platform-express` |
| `follow-redirects` | `1.16.0` → `1.16.3` | transitive of `axios` |

**Root `pnpm.overrides`** (added in `/package.json` because these transitives
were still below their fix versions after the in-range updates; each pinned to
the **minimum** patched version):

| Package | Old → New | Reason |
|---|---|---|
| `proxy-addr` | `2.0.7` → `2.0.8` | transitive of `backend>@nestjs/platform-express>express` (GHSA-jqcg-44mw-7w3h, critical) |
| `body-parser` | `2.3.0` → `2.4.0` | transitive of `backend>@nestjs/platform-express>express` (GHSA-27r3-jxmh-p828) |
| `qs` | `6.15.3` → `6.16.1` | transitive of `backend>@nestjs/platform-express>express` (minimum covering all qs advisories) |
| `semver@>=7.0.0 <7.8.6` | `7.8.5` → `7.8.6` | version-scoped so `semver@6.3.1` (dev-only Babel) is untouched; production path `backend>@nestjs/jwt>jsonwebtoken>semver` (GHSA-rfgr-cjwv-66j6) |
| `fast-uri` | `3.1.4` → `3.1.9` | transitive of `frontend>@hookform/resolvers>ajv` (minimum covering all fast-uri advisories) |

No override was added for `zod`, `deepmerge-ts`, or `effect`.

**Final `pnpm audit --prod`** (exit 1; 3 remaining, all deferred exceptions):

```text
3 vulnerabilities found
Severity: 3 high
```

Remaining advisories and deferral rationale:

- **`zod` — GHSA-mrhx-c7xc-m3w5** (high, `<4.6.6`; prod path `backend>zod`):
  deferred because the fix requires the zod v3 → v4 major migration (breaking
  changes across backend schemas and frontend forms). Not runtime-reachable as
  an attack vector: backend zod validates trusted environment/config values at
  startup, and frontend zod is client-side form validation.
- **`deepmerge-ts` — GHSA-ggr8-5vv4-36mx** (high, `<8.0.0`; prod path
  `backend>prisma>@prisma/config>deepmerge-ts`): deferred because it is
  exact-pinned by Prisma under `@prisma/config`. Not runtime-reachable:
  `@prisma/config` is Prisma CLI/config-time only, not loaded by the running
  server.
- **`effect` — GHSA-7589-6fvf-x4pw** (high, `<=3.22.0`; prod path
  `backend>prisma>@prisma/config>effect`): deferred because it is exact-pinned
  by Prisma under `@prisma/config`. Not runtime-reachable: Prisma CLI/config-time
  only, not server runtime.

**Re-gate after lockfile change (local, Node v24.22.1, local PostgreSQL 16)**

| Gate | Result |
|---|---|
| `pnpm lint` | pass — backend ESLint and frontend oxlint |
| `pnpm test` | pass — backend posting-engine **7 suites / 104 tests**, integration **5 suites / 88 tests**, e2e **5 suites / 59 tests**; frontend **54 files / 402 tests** |
| `pnpm --filter frontend test:coverage` | **402 passed**; coverage 94.2% statements / 89.89% branches / 97.16% functions / 96.61% lines |
| `pnpm --filter frontend build` | pass (`tsc -b && vite build`, 32 JS chunks) |
| `pnpm --filter frontend check:bundle` | **WARN** on raw (acceptable for a security patch; not a fail) — total JS raw **577,814 B = 564.27 KiB** (printed 564 kB `[WARN]`; baseline 549.99 KiB; warn >550 KiB, fail >700 KiB) and initial-load gzip **111,340 B = 108.8 kB** (baseline 104.1 kB; warn >130 kB, fail >160 kB; `[ok]`) |
| `pnpm --filter frontend e2e` (Playwright) | **128 passed, 16 skipped** (52.2 s); no visual diffs, baselines unchanged |
| `pnpm --filter backend build` | pass (`nest build`) |

## Stage B/C — v1.1.0 deploy (2026-12-17)

Release PR #37 (`Dev` → `main`) merged at `ba149df`
(`ba149df54523ef3ad9336cf057b819aeff830a32`); the deploy pipeline and
automated live spot checks were executed on 2026-12-17 (curl only, no browser,
no dashboard logins, no production mutations beyond the QA account described).

- **Deploy workflow (`deploy.yml`) run:** [50113489192](https://github.com/Hirushikanth/Tally/actions/runs/50113489192)
  — **SUCCESS** (17:25:21–17:28:25 UTC, all steps green).
  - Migrations (owner connection): 13 migrations found, **7 pending applied
    cleanly** (6 earlier migrations already on production from v1.0.0) —
    `20261216120000_enforce_member_leave_zero_balance`,
    `20261216130000_remove_settled_trip_status`,
    `20261216140000_enforce_refund_and_posting_integrity`,
    `20261216150000_add_refresh_token_family_id`,
    `20261216160000_conditional_revoke_append_only_privileges`,
    `20261216170000_drop_balance_snapshot`,
    `20261217090000_add_read_path_indexes`; "All migrations have been
    successfully applied."
  - Render: deploy `dep-dci1meflot8c73emilig` reached `live` (attempt 8, ~71 s);
    health wait passed after 10 s.
  - Vercel: production deploy ready in 25 s, aliased to
    `https://tally-spa.vercel.app`.
  - Live smoke: "Smoke journey passed: register -> trip -> expense ->
    balances" (17:28:16 UTC).
- **CI workflow (`ci.yml`) run on the same commit:** [50113489223](https://github.com/Hirushikanth/Tally/actions/runs/50113489223)
  — **SUCCESS** (completed 17:30:56 UTC; backend integration 88 passed, e2e 59
  passed).

**Live checks (17:29–17:32 UTC)**

| Check | Result | Evidence |
|---|---|---|
| LQ-01 health | PASS | `GET /health` 200 `{"status":"ok"}`; `GET /health/ready` 200 `database: up` |
| LQ-02 Helmet headers | PASS | CSP, HSTS, nosniff, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: no-referrer`, COOP/CORP, etc. present; `X-Powered-By` absent |
| LQ-03 CSP smoke (Vercel) | PASS | `/`, `/theme-init.js`, `/assets/index-C91AALLx.js` all 200 with identical strict CSP matching `frontend/vercel.json` (`script-src 'self'`, no inline scripts; sentry ingest hosts in `connect-src`) |
| LQ-04 error mapping | PASS | duplicate email 409; unknown trip `GET /trips/:id` 404; invalid body 400; all include `requestId`, no internals (ledger route on unknown trip returns 403 via membership guard — documented non-member posture) |
| LQ-05 recovery endpoint | PASS | `forgot-password` known QA email 200 `{found:true, questions:[2]}`; unknown email 200 `{found:false, questions:[]}` (D6 accepted); verify/reset + inline UI not exercised |
| LQ-06 throttling spacing | PASS | 6 spaced auth calls (17–19 s apart) all accepted, no premature 429; threshold not deliberately tripped |
| LQ-07 masked 5xx | PENDING | Genuine 5xx case not triggered |
| LQ-08 API half | PASS | register 201, login 200, uppercase-email login 200; browser logout/reload/refresh half pending |
| LQ-09 API half | PASS | trip 201 (`Phase 5 QA journey`), shared expense 201 (10000 minor units), balances 200 `{tripId,totalSum:0,balances:[{memberId,userId,userName,userEmail,role,balance}]}`, summary 200 (`totalSpent:10000`); single-member only, all six event types/second member/settle UI pending |

**QA account used:** `qa-phase5+1797528597@example.com` (created via live
`POST /auth/register` with two security questions; password not recorded in
the repo).

**Deferred / not run:** browser UI journey cases (LQ-08/09 browser halves,
LQ-10 browser half, LQ-11–LQ-16), local backend-stopped error states (LQ-17),
Sentry boot/event verification, `visual.yml` dispatch, tagging, and maintainer
SR/VC/N-07 checks. (Production demo seeding and the LQ-10 API half were
completed separately on 2026-12-17 — see below.)

## Demo seeding — production (2026-12-17)

Production demo account seeded for L-3 against the live Neon database
(`neondb`, project Tally, branch `production`; the project has one database).

- **Connection obtained via Neon dashboard:** Connect → `production` branch,
  pooled endpoint (`-pooler`, `channel_binding=require`), existing
  `app_runtime` role password revealed with the dashboard's Show password
  toggle and copied with Copy snippet (no password reset). **Path A.**
- **First attempt (`app_runtime`) failed and rolled back:** `pnpm --filter
  backend seed:demo` stopped at a `BusinessEvent` insert with `42501
  permission denied for table BusinessEvent`. Root cause: the
  `enforce_refund_integrity` trigger runs `SELECT ... FOR UPDATE` on
  `BusinessEvent` for the REFUND event, which needs UPDATE privilege; migration
  `20261216160000_conditional_revoke_append_only_privileges` revoked UPDATE
  from `app_runtime`. The seed transaction rolled back (confirmed no
  `demo@tally.app` user or demo trip afterwards). Observation for follow-up:
  the same trigger privilege requirement applies to live API refund writes
  under `app_runtime`.
- **Successful seed (owner connection from the same dashboard dialog):** with
  the dashboard-revealed existing `neondb_owner` pooled connection string
  (again no reset), the same command succeeded:
  - trip `Kandy Weekend — demo` (`cmxrunn0k0008czg8jkyxzxii`) — ARCHIVED, LKR;
  - 5 members, 9 events; per-trip posting sum 0;
  - balances (minor units): Demo User (OWNER) −1,720,000; Nimal (ADMIN)
    +480,000; Amaya (MEMBER) +1,240,000; Kasun (MEMBER) 0; Tharindu (VIEWER) 0.
- **Live API verification (2026-12-17, curl; single auth call):**
  - `POST /auth/login` (`demo@tally.app`) → **200** with access and refresh
    tokens;
  - `GET /trips` (authenticated) → **200**, `Kandy Weekend — demo`
    (`cmxrunn0k0008czg8jkyxzxii`) present with status **ARCHIVED**, 5 members,
    9 events;
  - `POST /trips/:id/events/shared-expense` → **409** `Trip is archived and
    read-only` (body includes `requestId`);
  - `GET /trips/:id/summary` → **200**, `totalSpent: 8100000` (Stay 5,000,000;
    Food 1,350,000; Transport 1,000,000; Activities 750,000).
  - LQ-10 API half PASS; browser half (archived banner, hidden write controls,
    rendered content) remains PENDING.
- **Temp role:** none created (Path B not needed); no role or password was
  reset or altered, so no cleanup was required.
- **Secrets:** the connection strings and passwords were passed only as
  one-command shell environment variables; none were written to any file,
  commit, or documentation.

## Refund hotfix deploy (2026-12-17)

- **Deploy workflow (`deploy.yml`) run:** [50121334056](https://github.com/Hirushikanth/Tally/actions/runs/50121334056)
  — **SUCCESS** (main @ `ebffdc7`): 14 migrations found, applied
  `20261218000000_refund_trigger_advisory_lock`; Render live; Vercel deployed
  and aliased to `https://tally-spa.vercel.app`; live smoke passed.
- **CI workflow run:** [50121334028](https://github.com/Hirushikanth/Tally/actions/runs/50121334028)
  — **SUCCESS**.
- **Live refund proof:** REFUND 1000 → 201, REFUND 4000 → 201, over-cap
  REFUND 1 → 400; ledger balances `totalSum: 0`, summary `totalSpent: 0`;
  `/health` and `/health/ready` 200. Details in
  [MANUAL_TEST_REPORT.md](MANUAL_TEST_REPORT.md) "Refund hotfix — live
  verification (2026-12-17)".

## Live UI journey + Sentry check (2026-12-17)

Executed against the deployed v1.1.0 stack in **Microsoft Edge (Chromium) on
macOS** via the browse extension (real profile, site storage cleared at start;
viewports 1440×900, 820×1180, 390×844; light + dark). Two temporary QA accounts
were registered through the UI (`qa-phase5-ui+1797531691@example.com`,
`qa-phase5-ui2+1797531691@example.com`; passwords not recorded in the repo),
auth actions spaced ≥15 s, then the public demo account was used for the
archived-trip checks and screenshots. No production configuration or data was
changed outside the normal QA journey writes.

**Live browser results (18:21–18:50 UTC)**

| Case | Result | Evidence |
|---|---|---|
| LQ-08 | **FAIL** | Register via UI passed, uppercase-email login 200 normalized lowercase, Sign out cleared `tally-auth` and redirected `/login` with `POST /api/auth/logout` 200. **Reload at `/trips` returned Vercel `404 NOT_FOUND`** (`curl` `/login` and `/trips` → 404; `frontend/vercel.json` has only the `/api/:path*` rewrite, no SPA fallback). Session persisted in localStorage across the 404: opening `/` loaded the SPA and landed on `/trips` as QA UI One. **Open launch-blocking finding** — needs SPA fallback rewrite to `/index.html`, re-deploy and re-test. |
| LQ-09 | **PASS** | Browser created trip `Phase 5 Live UI Journey` (`cmxrw2bob0017g120ludhbf5e`), added QA UI Two, and recorded all six event types: shared expense Rs 1,000 EQUAL Food, loan Rs 300, repayment Rs 100, settlement Rs 200, refund Rs 100, adjustment +50/−50. Balances +Rs 500 / −Rs 500 (nets to 0); ledger 6 movements ending +Rs 500; settle-up suggestion `QA UI Two pays QA UI One Rs 500`; dashboard summary/recent loaded (`Spent together Rs 900`, Food Rs 900). |
| LQ-10 | **PASS** (API + browser) | Demo login OK; `Kandy Weekend — demo` shows `This trip is archived and read-only` banner; seeded content renders (5 travelers, 9 expenses, Spent together Rs 81,000, You owe Rs 17,200, 4 categories, balances +12,400 / +4,800 / 0 / 0 / −17,200); zero write controls on dashboard/expenses/settle and no Refund button in details modal; reads work on all pages; direct browser-session write → **409** `Trip is archived and read-only` with `requestId`. |
| LQ-11 | **PASS** | QA UI Two (non-owner, owes Rs 500): direct browser-session leave → **400** `Cannot leave this trip with a non-zero balance. Settle your balance first.`; Leave dialog showed guidance and disabled Leave; settled via Settle up → `Everyone is square`; Leave enabled and succeeded → `/trips` `No trips yet`. |
| LQ-12 | **PASS** | After >16 min idle: Settings navigation `GET /api/auth/security-questions` **401** (1.04 s) → `POST /api/auth/refresh` **200** (4.68 s) → retried GET **200** (0.68 s), silently. Logout cleared auth; replayed stashed refresh token → **401** `Invalid refresh token` with `requestId`. |
| LQ-13 | **PENDING** (attempted) | After ~16 min idle (last API call 18:31 UTC, trigger 18:47 UTC) the request chain completed in ~6.4 s total, never exceeding the 8 s threshold; no slow-request notice appeared. Notice/copy remains unverified live. |
| LQ-14 | **PASS** | 48 layout checks across trips/dashboard/expenses/balances/settle/ledger/settings at 1440/820/390 × light/dark: zero horizontal overflow. Add-expense modal trap (30 Tab + 8 Shift+Tab inside dialog), background `inert`, Escape closes and restores focus; mobile More bottom sheet at 390×844 is `role=dialog`, `aria-modal`, trap + Escape restore; 2 px focus outline visible; emulated 390 touch audit all visible controls ≥44 px (only clipped off-screen skip-link 43 px excluded). Real-device checks remain maintainer PENDING. |
| LQ-15 | **PASS** | Real Edge + axe-core 4.14.1 (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`): live login light/dark, trips dark, demo dashboard light/dark and active QA dashboard light — **0 violations** (0 critical/serious; 1 incomplete per scan). |
| LQ-16 | **PASS** | `prefers-reduced-motion: reduce` on live dashboard: page-transition computed animation duration `1e-05s`, transition duration `1e-05s`, opacity 1 / identity transform; content visible and usable. |
| LQ-17 | **PENDING** | LOCAL-only case (local stack, backend stopped) — intentionally not run against production in this live pass. |

**Sentry dashboard check (`tally-rz`, 18:32–18:35 UTC; no fake errors)**

- **`tally-api` (`4512618094723072`) — receiving live data.** Project dashboard
  14D: 70 total transactions; Explore → Traces (24H) showed ~266 spans, latest
  from this live session at 18:33 UTC. Releases list `ebffdc757a45` (hotfix
  deploy 18:06 UTC) and `ba149df54523` (release deploy 17:25 UTC), 24h adoption
  47% / 53%, crash-free 100%, 0 crashes, 0 new issues. Issues 0, All Errors
  (24H) 0, Logs not configured. **No `sentry_sdk.init` boot/startup event is
  visible in Issues/Errors** — boot-event claim remains unverified (data flow
  and release adoption confirmed; NestJS `Sentry.init` has no explicit boot
  message).
- **`tally-spa` (`4512618097344512`) — no events visible.** Number of Errors 0,
  All Issues 0, no releases/sessions/transactions, All Errors (24H) no
  results. No deliberate frontend error was triggered, so SPA event delivery
  is not confirmed by a received event (DSN setup only).

**README screenshots (WP5 / Appendix C, captured live 2026-12-17)**

Stored under [`docs/assets/screenshots/`](../../../../assets/screenshots/); all
≤ 261 KB, cropped to app viewport (no browser chrome), captured logged in as
the demo user except shot 1. Shots 3, 4, 6 are 1425×900 because Edge reserved
a 15 px classic scrollbar inside the 1440 px viewport; shot 1/2/5 are 1440×900;
mobile shots are 390×844.

- `01-login-light-1440.png` — login, light, 1440
- `02-trips-dark-1440.png` — trips list, dark, 1440
- `03-dashboard-light-1440.png` — archived demo dashboard (banner + summary + chart), light, 1440
- `04-balances-dark-1440.png` — balances, dark, 1440
- `05-settle-light-1440.png` — settle up with suggestions, light, 1440
- `06-ledger-dark-1440.png` — member ledger with event rows, dark, 1440
- `07-dashboard-mobile-light-390.png` — dashboard mobile, light, 390
- `08-balances-mobile-dark-390.png` — balances mobile, dark, 390
- Shot 9 (GIF, Should) not captured.

## Visual baseline refresh (2026-12-17)

- **First GitHub visual run:** [50115468716](https://github.com/Hirushikanth/Tally/actions/runs/50115468716)
  on `main` @ `ebffdc7` — **FAILURE**: 6 of 128 visual shots failed, all at
  the 390px viewport (dashboard, ledger, more-sheet; light + dark), each
  ~743 pixels (~1% of the image). Triage: runner-vs-local-container font
  rasterization drift, not a product regression; the a11y suite was green and
  no product code had changed since the baselines (D8).
- **Refresh run:** [50124186318](https://github.com/Hirushikanth/Tally/actions/runs/50124186318)
  on `main` @ `ebffdc7` with `update_snapshots=true` — **SUCCESS**. Downloaded
  the `visual-snapshots-linux` artifact and verified only the 6 predicted
  390px PNGs differed (small size deltas, same 390×844 dimensions); all other
  58 baselines and all 64 file paths were unchanged.
- **Human-signed commit:** `9a7165b` on `feat/phase5-visual-baselines`
  (from `origin/Dev` @ `f77c881`), staging only those 6 PNGs under
  `frontend/e2e/__screenshots__/linux/`.
- **Confirming run:** [50125397398](https://github.com/Hirushikanth/Tally/actions/runs/50125397398)
  on `feat/phase5-visual-baselines` @ `9a7165b` — **SUCCESS**: 128 passed,
  16 skipped, 0 failed (all 6 previously failing 390px shots now pass; a11y
  green).

## Neon ops drills (2026-12-18)

WP4 drills executed 2026-12-18 local time (Asia/Colombo, GMT+5:30; 18:58–19:02
UTC on 2026-12-17) in Microsoft Edge via the browse extension against Neon
project **Tally** (`super-heart-03708338`), default/primary branch
`production` (`br-twilight-brook-azbwnjcj`), database `neondb`. Connection
strings and passwords were obtained via the dashboard (Show password / Copy
snippet, no password resets) and passed only as shell environment variables;
none were written to any file, commit, or report. The `production` branch was
never written or reconfigured.

### Drill 1 — D1 role/grant check (production, owner SQL editor)

- **Login roles:** `cloud_admin`, `neondb_owner`, `neon_service`,
  `app_runtime` (all `rolcanlogin = t`). `app_runtime` is not superuser, has
  no `BYPASSRLS`/`CREATEROLE`/`CREATEDB`/replication; `neondb_owner` is a
  member of `{neon_superuser,app_runtime}`.
- **Table grants** (`information_schema.role_table_grants`, grouped):
  - `app_runtime`: `Posting` → `INSERT,SELECT`; `BusinessEvent` →
    `INSERT,SELECT` (no `UPDATE`/`DELETE` on either append-only table).
    `Attachment`, `Member`, `PasswordResetToken`, `RefreshToken`,
    `SecurityQuestion`, `Trip`, `User`, `_prisma_migrations` →
    `DELETE,INSERT,SELECT,UPDATE` (mutable-table CRUD retained by design).
  - `neondb_owner`: `DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE`
    on all 10 tables.
- **Schema/sequences:** `has_schema_privilege('app_runtime','public','USAGE')`
  = `t`; no sequences exist in `public` (only the schema row was returned).
- **Note:** `app_runtime` has no UPDATE/DELETE on the append-only tables
  `Posting` and `BusinessEvent`; it retains UPDATE/DELETE on the mutable app
  tables as provisioned. This matches migration
  `20261216160000_conditional_revoke_append_only_privileges`.

### Drill 2 — PITR verification

- Neon **Backup & Restore** for `production`: "Restore from history —
  Instantly restore this branch to any point in the past **6 hour history
  window**." Earliest-restorable at check time (2026-12-18 00:28 GMT+5:30 /
  18:58 UTC): **Dec 17, 2026 6:28 pm GMT+5:30 = 12:58 UTC**.
- PITR is enabled by default; the actual retention is **6 hours** on the
  **Free plan**, not the "7-day retention on the free tier" stated in
  `DEPLOYMENT.md` (gap noted below).

### Drill 3 — First weekly snapshot

- Created via **Backup & Restore → Create snapshot** at 2026-12-17 18:58:27
  UTC (2026-12-18 00:28 GMT+5:30), then renamed to **`weekly-2026-12-18`**
  (documented `weekly-YYYY-MM-DD` convention; first weekly snapshot).
- Source `production`, size **32.75 MB**, "Expires on: never". Dashboard
  reports "1 snapshot created. No schedule set." and Free plan limits: one
  manual snapshot, schedules require upgrade. The snapshot is a Neon snapshot
  object, not a fork/branch with compute (the Branches page lists only
  `production`). **It stays as the backup.**

### Drill 4 — Restore drill

- Created throwaway branch **`restore-drill-2026-12-18`** (ID
  `br-old-butterfly-azkz83ma`) via **Branches → Create branch → Branch data
  and schema from a past point in time** at **2026-12-17 23:40 GMT+5:30 =
  18:10 UTC** (four minutes after the 18:06 UTC hotfix deploy), parent
  `production`; auto-delete default set expiry to 2026-12-19 00:30 GMT+5:30.
- Connection details: **owner** role `neondb_owner`, **pooled** endpoint
  (`-pooler`, pooling enabled), password revealed with Show password and
  copied with Copy snippet (no reset).
- **Migrations** (Node v24.22.1, `DATABASE_URL` env var only):
  - `pnpm --filter backend exec prisma migrate deploy` → **14 migrations
    found in `prisma/migrations`; No pending migrations to apply.**
  - `pnpm --filter backend exec prisma migrate status` → **Database schema
    is up to date!**
- **Read smoke via `psql`** (owner connection): counts — `User` 25, `Trip`
  20, `Member` 27, `BusinessEvent` 41, `Posting` 94, `Attachment` 0,
  `RefreshToken` 56. Demo account `demo@tally.app` (Demo User) and archived
  demo trip `Kandy Weekend — demo` (`cmxrunn0k0008czg8jkyxzxii`, LKR) exist.
  Refund trigger **`trigger_enforce_refund_integrity`** present on
  `BusinessEvent` (`tgenabled = O`); 14 applied migrations including
  `20261218000000_refund_trigger_advisory_lock` (finished 2026-12-17
  18:04:14 UTC). `app_runtime` grant posture on the restored copy matched
  drill 1 exactly (same 20 grouped table-grant rows, `public` schema USAGE
  `t`, no sequences, same 4 login roles).
- The full API smoke journey (register → trip → expense → balances) was not
  replayed; the read-only SQL smoke above was used.

### Drill 5 — Cleanup

- Deleted **only** `restore-drill-2026-12-18` via Branches → row actions →
  Delete at ~2026-12-17 19:01–19:02 UTC (2026-12-18 00:31–00:32 GMT+5:30).
  Branches page confirms **1 Branch** (only `production`); Backup & Restore
  still lists snapshot `weekly-2026-12-18` (source `production`, 32.75 MB,
  expires never). No other branches or roles were touched.

### DEPLOYMENT.md procedure check — gaps found

- **Retention mismatch:** `DEPLOYMENT.md` says PITR has "7-day retention on
  the free tier"; dashboard shows a **6-hour** history window on this Free
  plan project.
- **Snapshot/schedule mismatch:** `DEPLOYMENT.md` describes a weekly
  snapshot branch with dashboard scheduled-branch creation and "keep ≥ 4";
  Free plan has **no schedules** and a **1 manual snapshot** limit, and the
  snapshot is a snapshot object rather than a branch in the Branches list.
- **Restore-to-new-branch path:** `DEPLOYMENT.md` says "Restore → point in
  time ... restore to a new branch"; the branch **Backup & Restore →
  Restore from history** dialog restores `production` **in place** (renaming
  the current branch to `production_old_<timestamp>` as backup). Creating a
  separate restored branch requires **Branches → Create branch → Branch data
  and schema from a past point in time** (what this drill used).
- **Meta-commands:** `DEPLOYMENT.md`/checklist say to run `\du` and `\dp` in
  the Neon SQL editor; the web SQL editor accepts SQL only, so catalog queries
  against `pg_roles` / `information_schema.role_table_grants` were used for
  the equivalent evidence.

## Final deploy + deep-link re-verification (2026-12-17/18)

- **Deploy workflow (`deploy.yml`):** run
  [50134631637](https://github.com/Hirushikanth/Tally/actions/runs/50134631637)
  — **SUCCESS** on `main` @ `749e58a` (PR #47, SPA fallback rewrite),
  19:09:25–19:11:54 UTC (deploy job 2m26s).
  - **Migrations (owner connection):** `prisma migrate deploy` reported `14
    migrations found in prisma/migrations` and `No pending migrations to
    apply.` — clean no-op, no new migration.
  - **Render:** deploy `dep-dci36uugekts73bu0q0g` triggered 19:09:47 UTC;
    reached `live` on attempt 8 (19:10:59 UTC); `/health` healthy after 10 s.
  - **Vercel:** production deploy
    `https://tally-ifgoymd7a-hirushi123m-gmailcoms-projects.vercel.app` ready
    in 26 s, aliased to `https://tally-spa.vercel.app`; serves `main` @
    `749e58a`.
  - **Live smoke:** `Smoke journey passed: register -> trip -> expense ->
    balances` (19:11:51 UTC).
- **CI workflow run:** [50134631660](https://github.com/Hirushikanth/Tally/actions/runs/50134631660)
  on the same commit — **SUCCESS** (completed 19:15:40 UTC).
- **Deep-link curl proof (2026-12-17 ~19:12 UTC):** `/`, `/trips`, `/login`,
  `/trips/some-id`, `/settings`, `/auth/reset-password` → **200 `text/html`**
  SPA `index.html` (same ETag as `/`; non-root routes previously returned
  404); `/theme-init.js` and `/assets/index-C91AALLx.js` → **200**
  `application/javascript`; `/api/health` via `https://tally-spa.vercel.app`
  → **200**; CSP on `/` and `/trips` unchanged and identical to
  `frontend/vercel.json`.
- **Edge browser re-verification (19:13–19:16 UTC):** direct `/trips` loaded
  the SPA (HTTP 200); unauthenticated `/trips` (after clearing `tally-auth`)
  landed on `/login` (200, SPA); hard reload on `/trips` stayed in the app;
  one auth call (demo `demo@tally.app` login) landed `/trips` in ~2.7 s;
  clicking the archived demo trip and **hard-reloading
  `/trips/cmxrunn0k0008czg8jkyxzxii`** reloaded in place (200, title "Kandy
  Weekend — demo — Tally", archived banner "This trip is archived and
  read-only" visible, demo dashboard intact); nested
  `/trips/cmxrunn0k0008czg8jkyxzxii/expenses` and `.../balances` reloads also
  succeeded in place (200, archived banner, zero write controls; no
  production writes made). Evidence screenshot:
  [`deeplink-reload-archived-demo-2026-12-17.png`](deeplink-reload-archived-demo-2026-12-17.png).
- **LQ-13:** no slow-request notice appeared during login/reloads (login
  ~2.7 s, reload ~3.8 s; a post-login reload issued 28 requests with 0
  failures and none >1.5 s) — not triggered naturally, remains **PENDING**.
- **Post-deploy health:** `GET /health` → **200** `{"status":"ok"}`;
  `GET /health/ready` → **200** `database: up`.
- **Result:** Finding 2 FIXED + VERIFIED LIVE; LQ-08 → **PASS**.

## Release checklist backlog (unchecked live items)

> **Historical WP0 snapshot (2026-12-17).** Superseded by the 2026-12-18
> sign-off in [RELEASE_CHECKLIST.md](../../../../operations/RELEASE_CHECKLIST.md):
> the checked items and the explicit "Exceptions / deferred at sign-off" block
> there are authoritative. The list below is retained as written for the WP0
> record.

Tracking backlog from `docs/operations/RELEASE_CHECKLIST.md` at WP0
(2026-12-17). All remain unchecked until verified against the deployed v1.1.0
stack; items marked *local/automated* are repeated here only because the
checklist's release-commit gate has not yet been re-run on the release commit.

- **§1 Configuration & secrets:** `.env.example` matches Render/Vercel;
  `JWT_SECRET` set fresh and boot-refusal verified; pooled `DATABASE_URL` uses
  `app_runtime` and `DATABASE_URL_OWNER` is owner; `REFRESH_REPLAY_GRACE_MS`
  confirmed; Node 24 in `.nvmrc`/engines/Dockerfiles/workflows; `CORS_ORIGINS`
  and `FRONTEND_URL` match SPA origin; `VITE_API_URL` unset or `/api`;
  CSP header parity on both targets; `NODE_ENV=production` confirmed; Sentry
  decision recorded (if enabled, DSNs set before build).
- **§2 Database:** owner `prisma migrate deploy` applies all 13 migrations;
  D1 manual role/grant check on production Neon via SQL catalog queries
  (`pg_roles`, `information_schema.role_table_grants`; Neon SQL editor does
  not accept `\du`/`\dp` meta-commands); append-only enforcement understood;
  migration behavior spot-checks (`20261216120000`, `130000`, `140000`,
  `150000`, `160000`, `170000`, `20261217090000`).
- **§3 API health & security:** live `/health` and `/health/ready` 200; rate
  limits active in production; CORS allowlist + Helmet headers + no
  `X-Powered-By`; live error mapping (409/404/400/422, masked 5xx with
  `requestId`); recovery behavior (all stored answers, single-use atomic reset,
  inline errors without SPA redirect); CSP/header smoke on deployed Vercel and
  nginx origins.
- **§4 Error reporting:** Sentry outcome recorded (boot event + test error on
  live stack if enabled).
- **§5 Testing & security coverage:** CI green on `main` release commit;
  recovery coverage; refresh-token coverage; ledger/domain coverage; D1
  automated coverage; D2 static check (`BalanceSnapshot` absent); D3 static
  Node 24 check; CSP/config coverage; throttling coverage; frontend
  coverage/budgets + `pnpm audit --prod`; Phase 3 release-commit gate; trip
  summary endpoint verification; read-path index migration on production;
  Phase 3 manual browser smoke on deployed stack; Phase 3 live stack check;
  Phase 4 release-commit gate; `visual.yml` dispatch verification on GitHub;
  Phase 4 maintainer manual verification; Phase 4 live stack check.
- **§6 Manual QA:** full live browser journey (register/logout/login/recovery);
  create trip/member + all six event types; archived read-only + leave
  rules/refund caps; silent refresh + logout revocation; backend-stopped error
  states (record as local); responsive + keyboard modal walkthrough; axe scan
  on login/trips/dashboard (0 critical/serious); reduced motion; live deploy
  smoke + CSP/header smoke.
- **§7 Backups & restore drill:** Neon PITR enabled/6-hour Free-plan retention
  understood; manual weekly snapshot `weekly-YYYY-MM-DD` created (one manual
  snapshot, no schedules; replace old with new each week); quarterly restore
  drill performed end to end and throwaway branch deleted; honest v1.0.0
  restore-drill item closed only by actual performance.
- **§8 Release:** `DEPLOYMENT.md` matches v1.1.0 topology; rollback plan known;
  tag `v1.1.0` after checks; deploy through CI/CD pipeline only; post-deploy
  health/smoke/CSP checks recorded with date and evidence.

## Artifacts

| File | Purpose |
|---|---|
| [MANUAL_TEST_PLAN.md](MANUAL_TEST_PLAN.md) | Live-stack and maintainer test cases from Appendix A (LQ-01–LQ-17, SR-01–SR-05, VC-07/08/09, N-07) |
| [MANUAL_TEST_REPORT.md](MANUAL_TEST_REPORT.md) | Results table template (all cases PENDING) with WP0 local baseline evidence |
| [FIX_PLAN.md](FIX_PLAN.md) | Empty findings/fix template for WP3–WP6 |

## Related

- [Phase 5 Launch Readiness Plan](../../../planning/PHASE5_LAUNCH_READINESS_PLAN.md)
- [Release Checklist](../../../../operations/RELEASE_CHECKLIST.md)
- [Deployment Runbook](../../../../operations/DEPLOYMENT.md)
- [Phase 4 Manual Testing](../phase-4/README.md)
- [Testing conventions](../../../../testing/README.md)
