# Phase 5 Manual Verification — Fix Plan

**Source:** [MANUAL_TEST_REPORT.md](MANUAL_TEST_REPORT.md) and live verification
in Phase 5 WP3–WP4.
**Build tested:** deployed v1.1.0 stack (pending release); WP0 baseline local
on `feat/phase5-launch-readiness` from `Dev` at `1507279`.
**Branch:** `feat/phase5-release-verify` (launch verification follow-up).
**Status:** 2 findings logged, both **FIXED + VERIFIED LIVE**. Finding 1
(production demo seeding / live refunds) fixed on `feat/phase5-release-verify`
with a DB migration and restricted-role integration test; deployed via PR #39
(`main` @ `ebffdc7`) and **verified live 2026-12-17** (deploy run 50121334056).
Finding 2 (SPA deep-link 404 on Vercel) fixed on `feat/phase5-spa-fallback`,
deployed via PR #47 (`main` @ `749e58a`, deploy run 50134631637) and
**verified live 2026-12-17**.

## Findings

| ID | Severity | Related case | Finding | Owner | Status |
|---|---|---|---|---|---|
| 1 | P0 (launch) | Demo seeding — production; live REFUND writes | REFUND inserts fail with `42501 permission denied for table BusinessEvent` under restricted `app_runtime` because `trigger_enforce_refund_integrity` uses `SELECT ... FOR UPDATE` on `BusinessEvent` (requires UPDATE, revoked by D1) | backend/data | **FIXED + VERIFIED LIVE 2026-12-17** — migration `20261218000000_refund_trigger_advisory_lock` + `backend/tests/restricted-role-refund.integration-spec.ts`; deployed via run 50121334056 and live refunds passed (201/201/400) |
| 2 | P0 (launch) | LQ-08 — live deep-link/reload on client routes | Reloading or curling any non-root SPA route (`/login`, `/trips`) returns Vercel `404 NOT_FOUND` because `frontend/vercel.json` has only the `/api/:path*` rewrite and no SPA fallback rewrite to `index.html` | frontend/deploy | **FIXED + VERIFIED LIVE 2026-12-17** — catch-all `/(.*)` → `/index.html` rewrite deployed via PR #47 (`main` @ `749e58a`), deploy run 50134631637; non-root routes 200 SPA HTML and Edge deep-link reloads succeed; LQ-08 PASS |

### Finding 1 — refund trigger requires UPDATE privilege under `app_runtime` (FIXED + VERIFIED LIVE)

**Evidence trail**

- **Discovery:** [README.md](README.md) "Demo seeding — production (2026-12-17)".
  Production demo seed under `app_runtime` rolled back at a `BusinessEvent`
  insert with `42501 permission denied for table BusinessEvent`. Root cause:
  `enforce_refund_integrity` in
  `20261216140000_enforce_refund_and_posting_integrity` runs
  `SELECT ... FOR UPDATE` on the source `BusinessEvent` row for `REFUND`
  inserts, which requires UPDATE privilege; migration
  `20261216160000_conditional_revoke_append_only_privileges` revoked UPDATE
  from `app_runtime`. Demo seeding succeeded only via the owner connection;
  live API refunds under `app_runtime` had the same failure.
- **Fix:** migration `20261218000000_refund_trigger_advisory_lock` replaces the
  row lock inside `enforce_refund_integrity` with a transaction-scoped advisory
  lock keyed on the source event id
  (`pg_advisory_xact_lock(hashtext('refund_cap'), hashtext("refundOfId"))`),
  then re-reads the source event and re-evaluates all existing checks after
  acquiring the lock. No UPDATE/DELETE grants were restored (D1 least
  privilege preserved).
- **Regression coverage:** new
  `backend/tests/restricted-role-refund.integration-spec.ts` creates a test
  role with SELECT + INSERT only on `BusinessEvent`/`Posting` (mirroring
  `app_runtime`) and proves: (a) REFUND insert succeeds through the trigger,
  (b) concurrent REFUND inserts serialize so the cumulative cap cannot be raced,
  (c) direct UPDATE/DELETE on `BusinessEvent` and `Posting` fail with
  permission errors, (d) non-refund event inserts succeed.
- **Local re-test (2026-12-17, Node 24.22.1, local PostgreSQL 16):**
  `pnpm lint` pass; `pnpm --filter backend test` pass — posting-engine 7
  suites/104 tests, integration 6 suites/95 tests (was 5/88; new
  restricted-role spec 7 tests), e2e 5 suites/59 tests (backend total 18
  suites/258 tests); `pnpm --filter backend build` pass; `prisma migrate dev`
  applied `20261218000000_refund_trigger_advisory_lock` cleanly to `tally_dev`
  and `prisma migrate status` reports 14 migrations, schema up to date;
  migration SQL re-applied twice to `tally_dev` cleanly (idempotent);
  `pnpm --filter frontend test` 54 files/402 tests pass (frontend untouched).
  Frontend Playwright e2e skipped (no frontend change).
- **Live re-test (2026-12-17, VERIFIED LIVE):** PR #39 merged to `main` @
  `ebffdc757a455aa890f5145846651932c6db8b2e`; deploy workflow run
  [50121334056](https://github.com/Hirushikanth/Tally/actions/runs/50121334056)
  **SUCCESS** (18:03:50–18:06:15 UTC). Owner migration step reported **14
  migrations found** and applied
  `20261218000000_refund_trigger_advisory_lock`; Render deploy
  `dep-dci287u1egvs73e8aqcg` reached `live` (attempt 8) and `/health` was
  healthy after 10 s; Vercel production deploy ready in 21 s and aliased to
  `https://tally-spa.vercel.app`; live smoke passed ("register -> trip ->
  expense -> balances"). CI run
  [50121334028](https://github.com/Hirushikanth/Tally/actions/runs/50121334028)
  on the same commit **SUCCESS**. Live API refund proof with fresh QA account
  `qa-refund+1797530822@example.com` (register 201, login 200): trip
  `Refund hotfix QA` 201; `SHARED_EXPENSE` 5000 (EQUAL, single member) 201;
  `POST /trips/:id/events/refund` 1000 → **201**, second refund 4000 → **201**
  (exact cumulative full refund), third refund 1 → **400** `Cumulative
  refunds cannot exceed the original event amount (5000)` — previously the
  first refund failed with 500/42501. `GET /trips/:id/ledger/balances` → 200
  `totalSum: 0`, sole member balance 0; `GET /trips/:id/ledger` → 200 shows
  both REFUND postings plus the SHARED_EXPENSE posting;
  `GET /trips/:id/summary` → 200 `totalSpent: 0`; post-deploy `GET /health`
  200 and `GET /health/ready` 200 (`database: up`).

### Finding 2 — SPA deep links return Vercel 404 (FIXED + VERIFIED LIVE)

**Evidence trail**

- **Discovery:** [README.md](README.md) "Live UI journey" (LQ-08). On the
  live SPA (`https://tally-spa.vercel.app`), reloading `/trips` returned a
  Vercel `404 NOT_FOUND` page; `curl` on `/login` and `/trips` also returned
  404. Opening `/` worked, then in-app client navigation reached `/trips`,
  and session tokens persisted in localStorage across the 404 page.
- **Root cause:** `frontend/src/main.tsx` uses `BrowserRouter` (HTML5 history
  mode), so every client route must resolve to `index.html` on a hard
  navigation. `frontend/vercel.json` only rewrote `/api/:path*` to the Render
  API; with no `cleanUrls`/`trailingSlash` issue and no SPA fallback rewrite,
  Vercel returned 404 for all non-root paths.
- **Fix:** appended a catch-all rewrite in `frontend/vercel.json` **after**
  the `/api/:path*` rewrite:

  ```json
  { "source": "/(.*)", "destination": "/index.html" }
  ```

  Existing headers/CSP block and `/api` rewrite are unchanged. This is safe
  because Vercel applies the first matching rewrite (specific `/api` rule
  precedes the catch-all) and serves existing static files before rewrites,
  so assets, `theme-init.js`, and favicon bypass the fallback and only unknown
  client routes resolve to `index.html`.
- **Gates:** `pnpm lint` pass; `pnpm --filter frontend build` pass (Node
  24.22.1, pnpm 10.33.2). Frontend unit/e2e suites skipped — they do not
  exercise Vercel routing (local Playwright relies on Vite's own SPA
  fallback), and this change touches only deployment config.
- **Live re-test (2026-12-17, VERIFIED LIVE):** PR #47 merged to `main` @
  `749e58a214adb4b52d4e039e39a248e0d244aa48`; deploy workflow run
  [50134631637](https://github.com/Hirushikanth/Tally/actions/runs/50134631637)
  **SUCCESS** (19:09:25–19:11:54 UTC). Migrations were a clean no-op (`14
  migrations found in prisma/migrations`, `No pending migrations to apply.`);
  Render deploy `dep-dci36uugekts73bu0q0g` reached `live` (attempt 8) and
  `/health` was healthy after 10 s; Vercel production deploy
  `https://tally-ifgoymd7a-hirushi123m-gmailcoms-projects.vercel.app` ready in
  26 s and aliased to `https://tally-spa.vercel.app` (serves `main` @
  `749e58a`); live smoke passed; CI run
  [50134631660](https://github.com/Hirushikanth/Tally/actions/runs/50134631660)
  on the same commit **SUCCESS**. Curl (2026-12-17 ~19:12 UTC): `/`, `/trips`,
  `/login`, `/trips/some-id`, `/settings`, `/auth/reset-password` → **200
  `text/html`** SPA `index.html` (same ETag as `/`; previously 404 on
  non-root routes); `/theme-init.js` and `/assets/index-C91AALLx.js` → **200**
  `application/javascript`; `/api/health` via the SPA origin → **200**; CSP on
  `/` and `/trips` unchanged and identical to `frontend/vercel.json`. Edge
  (real browser, 19:13–19:16 UTC): direct `/trips` loaded the SPA (HTTP 200);
  unauthenticated `/trips` (cleared `tally-auth`) landed on `/login` (200,
  SPA); hard reload on `/trips` stayed in the app; demo login (`demo@tally.app`,
  one auth call) landed `/trips` in ~2.7 s; deep-link hard reload on
  `/trips/cmxrunn0k0008czg8jkyxzxii` reloaded in place (200, title "Kandy
  Weekend — demo — Tally", archived banner "This trip is archived and
  read-only" visible, demo dashboard intact); nested
  `/trips/cmxrunn0k0008czg8jkyxzxii/expenses` and `.../balances` reloads also
  succeeded in place (200, archived banner, zero write controls; no production
  writes). Evidence screenshot:
  [`deeplink-reload-archived-demo-2026-12-17.png`](deeplink-reload-archived-demo-2026-12-17.png).
  Post-deploy `GET /health` 200 and `GET /health/ready` 200 (`database: up`).
  **LQ-08 → PASS.** LQ-13 (slow-request notice) did not trigger naturally
  during this pass (no request visibly >8 s) and remains PENDING.

## Decisions recorded

_None yet._ Record any accepted trade-off or deferral here with a reason and
owner.

## Deferred / follow-ups

Post-release dependency advisories deferred by the pre-deploy Stage A patch
(2026-12-17; see [README.md](README.md) for the audit evidence):

1. **`zod` v4 migration — GHSA-mrhx-c7xc-m3w5** (high; `backend>zod`, currently
   `3.25.76`, fixed in `>=4.6.6`). Deferred because zod v4 is a breaking major
   migration across backend startup config validation and frontend form
   schemas. Not runtime-reachable as an attack vector: backend validates
   trusted env vars at startup and frontend validation is client-side.
   **Long-term fix:** migrate backend and frontend to zod v4 in a dedicated
   change, verify schemas/error handling, then bump to `>=4.6.6`.
2. **`deepmerge-ts` — GHSA-ggr8-5vv4-36mx** (high; `backend>prisma>@prisma/config>deepmerge-ts`,
   currently `7.1.5`, fixed in `>=8.0.0`). Deferred because it is exact-pinned
   by Prisma under `@prisma/config` (CLI/config-time only, never loaded by the
   server runtime). **Long-term fix:** revisit when Prisma updates its
   `@prisma/config` pins (or on the next Prisma upgrade); do not force a major
   override.
3. **`effect` — GHSA-7589-6fvf-x4pw** (high; `backend>prisma>@prisma/config>effect`,
   currently `3.21.0`, fixed in `>=3.22.1`). Deferred because it is
   exact-pinned by Prisma under `@prisma/config` (CLI/config-time only, never
   loaded by the server runtime). **Long-term fix:** revisit when Prisma
   updates its `@prisma/config` pins (or on the next Prisma upgrade); do not
   force an override.

## Re-test criteria

For each finding fixed: state the commit, the exact re-test performed against
the appropriate stack (local for local cases, deployed v1.1.0 for live cases),
the date, and the evidence. Blockers must be fixed and re-deployed through
`deploy.yml` before the `v1.1.0` tag.
