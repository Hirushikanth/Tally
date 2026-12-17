# Manual Test Report — Tally Phase 5 (Launch Readiness)

**Plan:** [MANUAL_TEST_PLAN.md](MANUAL_TEST_PLAN.md)
**Build under test (live):** deployed v1.1.0 stack from `main` @ `ba149df`
(Release PR #37), deployed 2026-12-17 by `deploy.yml` run
[50113489192](https://github.com/Hirushikanth/Tally/actions/runs/50113489192)
(success).
**WP0 baseline build:** local `feat/phase5-launch-readiness` from `Dev` at
`1507279` (local only; not live verification).
**Date started:** 2026-12-17.
**Date executed:** baseline local gates 2026-12-17; live pipeline + automated
API/security spot checks 2026-12-17 (17:25–17:32 UTC). Browser UI cases and
maintainer human checks remain pending.
**Tester:** agent (baseline local gates; live API/security automation) and
maintainer (screen-reader/device cases pending).
**Verdict:** **PARTIAL** — deploy pipeline green and automated live API/security
cases (including the LQ-10 API half after production demo seeding) PASS;
browser UI halves of LQ-08/LQ-09/LQ-10, LQ-07, LQ-11–LQ-17 and all maintainer
cases remain PENDING.

## Environment (WP0 baseline + live verification)

| Item | Value |
|---|---|
| OS | macOS (darwin) |
| Node | v24.22.1 (`.nvmrc` = 24) |
| pnpm | 10.33.2 |
| Database (local) | local PostgreSQL 16 on `localhost:5432`, database `tally_dev` |
| Live stack | v1.1.0 — SPA `https://tally-spa.vercel.app`, API `https://tally-api-f95d.onrender.com`, PostgreSQL on Neon |

## Baseline (WP0) — local evidence only

Recorded in [README.md](README.md) on 2026-12-17. **These are local results,
not live verification.**

| Gate | Result |
|---|---|
| `pnpm install --frozen-lockfile` | pass |
| `pnpm lint` | pass |
| Backend posting-engine | 7 suites / 104 tests passed |
| Backend integration (real PostgreSQL) | 4 suites / 85 tests passed |
| Backend e2e (real PostgreSQL) | 5 suites / 59 tests passed |
| Monorepo `pnpm test` | pass — backend all suites + frontend 54 files / 397 tests passed |
| `pnpm --filter frontend test:coverage` | 54 files / 397 tests passed; 94.2% stmts / 89.89% branch / 97.16% funcs / 96.61% lines (thresholds 40/40/40/30) |
| `pnpm --filter frontend build` | pass |
| `pnpm --filter frontend check:bundle` | pass — 550 kB raw printed (562,728 bytes = 549.54 KiB; warn >550 kB, fail >700 kB) / 103.4 kB gzip initial (warn >130, fail >160) |
| `pnpm --filter frontend e2e` (Playwright) | 128 passed / 16 skipped on macOS |
| `pnpm --filter backend exec prisma migrate status` | 13 migrations found; schema up to date |
| Local Docker Compose smoke | pass — health 200, ready 200 (DB up), SPA served, identical strict CSP on `/`, `/theme-init.js`, hashed asset; stack down afterwards |

## Live deploy evidence — WP3 Stage B (2026-12-17)

- **Release merge:** PR #37 (`Dev` → `main`), `main` @ `ba149df54523ef3ad9336cf057b819aeff830a32`.
- **Deploy workflow run:
  [50113489192](https://github.com/Hirushikanth/Tally/actions/runs/50113489192)
  — SUCCESS** (all steps green; 17:25:21–17:28:25 UTC).
  - **Migrations (owner connection):** `prisma migrate deploy` — **13
    migrations found**, **7 pending applied cleanly** (6 earlier migrations
    already present from v1.0.0): `20261216120000_enforce_member_leave_zero_balance`,
    `20261216130000_remove_settled_trip_status`,
    `20261216140000_enforce_refund_and_posting_integrity`,
    `20261216150000_add_refresh_token_family_id`,
    `20261216160000_conditional_revoke_append_only_privileges`,
    `20261216170000_drop_balance_snapshot`,
    `20261217090000_add_read_path_indexes`; "All migrations have been
    successfully applied."
  - **Render:** deploy `dep-dci1meflot8c73emilig` triggered; status reached
    `live` on attempt 8 (~71 s); `/health` healthy after 10 s.
  - **Vercel:** production deploy `https://tally-qlfic09ud-hirushi123m-gmailcoms-projects.vercel.app`
    completed, aliased to `https://tally-spa.vercel.app` (Ready in 25 s).
  - **Live smoke:** "Smoke journey passed: register -> trip -> expense ->
    balances" (17:28:16 UTC).
- **CI workflow run:
  [50113489223](https://github.com/Hirushikanth/Tally/actions/runs/50113489223)
  — SUCCESS** on the same commit (`ba149df`), completed 17:30:56 UTC (backend
  suites e.g. integration 88 passed, e2e 59 passed).
- **QA account used for live API journey:**
  `qa-phase5+1797528597@example.com` (QA-created account with security
  questions; password not recorded here).
- **Live live-check artifact timestamp:** 2026-12-17 17:29–17:32 UTC, curl only.

## Refund hotfix — live verification (2026-12-17)

- **Hotfix merge:** PR #39 (`Dev` → `main`), `main` @
  `ebffdc757a455aa890f5145846651932c6db8b2e`.
- **Deploy workflow run:
  [50121334056](https://github.com/Hirushikanth/Tally/actions/runs/50121334056)
  — SUCCESS** (18:03:50–18:06:15 UTC).
  - **Migration:** `prisma migrate deploy` found **14 migrations** and applied
    `20261218000000_refund_trigger_advisory_lock` cleanly (owner connection);
    "All migrations have been successfully applied."
  - **Render:** deploy `dep-dci287u1egvs73e8aqcg` triggered; status reached
    `live` on attempt 8; `/health` healthy after 10 s.
  - **Vercel:** production deploy
    `https://tally-ifoyna4m4-hirushi123m-gmailcoms-projects.vercel.app`
    ready in 21 s, aliased to `https://tally-spa.vercel.app`.
  - **Live smoke:** "Smoke journey passed: register -> trip -> expense ->
    balances" (18:06:12 UTC).
- **CI workflow run on the same commit:
  [50121334028](https://github.com/Hirushikanth/Tally/actions/runs/50121334028)
  — SUCCESS** (completed 18:09:44 UTC).
- **Live API rerun (2026-12-17, curl; auth calls spaced ≥15 s):**
  - QA account `qa-refund+1797530822@example.com` registered **201**, login
    **200**.
  - Trip `Refund hotfix QA` created **201**; `SHARED_EXPENSE` 5000 minor
    units (EQUAL, single member) **201**.
  - `POST /trips/:id/events/refund` 1000 → **201** (previously 500/42501);
    second refund 4000 → **201** (exact cumulative full refund allowed);
    third refund 1 → **400** `Cumulative refunds cannot exceed the original
    event amount (5000)` (advisory-lock cap still enforced).
  - `GET /trips/:id/ledger/balances` → **200**, `totalSum: 0`, sole member
    balance 0; `GET /trips/:id/ledger` → **200** with both REFUND postings and
    the SHARED_EXPENSE posting; `GET /trips/:id/summary` → **200**,
    `totalSpent: 0`, both refunds reflected (5000 expense + 5000 refunded).
  - Post-deploy `GET /health` → **200** `{"status":"ok"}`;
    `GET /health/ready` → **200** `database: up`.
- **Result:** Finding 1 fixed and verified live; refunds work end to end
  through the live API under `app_runtime`.

## Results — Live API & security spot checks (A.1)

| ID | Scope | Result | Evidence / notes |
|---|---|---|---|
| LQ-01 | LIVE | **PASS** | 2026-12-17 17:29 UTC: `GET /health` → 200 `{"status":"ok"}`; `GET /health/ready` → 200 `{"status":"ok","info":{"database":{"status":"up"}},...}`. |
| LQ-02 | LIVE | **PASS** | `curl -sI https://tally-api-f95d.onrender.com/health`: `Content-Security-Policy`, `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `X-Permitted-Cross-Domain-Policies: none`, `X-DNS-Prefetch-Control: off` all present; `X-Powered-By` absent. |
| LQ-03 | LIVE + LOCAL | **PASS** | Live Vercel `/`, `/theme-init.js`, `/assets/index-C91AALLx.js` all 200 with identical strict CSP: `default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://*.ingest.sentry.io https://*.ingest.us.sentry.io https://*.ingest.de.sentry.io https://*.ingest.eu.sentry.io; object-src 'none'; frame-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'` — matches `frontend/vercel.json`. Served HTML has only external `/theme-init.js` and module `/assets/index-C91AALLx.js` (no inline scripts). Local nginx CSP baseline passed in WP0 (same policy). |
| LQ-04 | LIVE | **PASS** | Duplicate-email register (same QA email immediately after register) → 409 `Email already in use`; `GET /trips/<unknown id>` → 404 `Trip not found`; `POST /trips` with `{}` → 400 validation (`name must be a string`, etc.). All error bodies include `requestId`, no internals/stack traces. Note: unknown-trip `GET /trips/<id>/ledger/balances` returns 403 `You are not a member of this trip` (membership guard before resource lookup; documented non-member posture, no enumeration). |
| LQ-05 | LIVE | **PASS** | Pre-login recovery API check: `POST /auth/forgot-password` with QA email → 200 `{"found":true,"questions":[{"id":..,"question":"First pet?"},{"id":..,"question":"Birth city?"}]}`; unknown email → 200 `{"found":false,"questions":[]}` (D6 enumeration accepted). Scope note: `verify-answers`/`reset-password` and inline-error UI behavior were not exercised in this pass. |
| LQ-06 | LIVE | **PASS** | Six production auth calls over ~2 min, spaced 17–19 s apart (register 201, duplicate register 409, login 200, uppercase-email login 200, forgot-password 200 ×2) — all accepted, no premature 429. Scope note: the 5/min 429 threshold was not deliberately tripped to avoid self-lockout; in-memory per-instance limiter limitation noted. |
| LQ-07 | LIVE | **PENDING** | Genuine 5xx case not triggered (no fabrication per plan); masked 5xx body shape awaits a genuinely failing production case. Error bodies on 400/403/404/409 did include `requestId` with no internals. |

## Results — Live browser journey (A.2)

| ID | Scope | Result | Evidence / notes |
|---|---|---|---|
| LQ-08 | LIVE | **PASS** (API half) | Register 201 (`qa-phase5+1797528597@example.com`), login 200, uppercase-email login 200 (case-insensitive). Browser half — logout, reload session persistence, silent refresh rotation — not yet run. |
| LQ-09 | LIVE | **PASS** (API half) | `POST /trips` 201 (`Phase 5 QA journey`, LKR, ACTIVE, OWNER member); `POST /trips/:id/events/shared-expense` 201 (amount 10000, EQUAL split, payer = sole member); `GET /trips/:id/ledger/balances` 200 `{"tripId":...,"totalSum":0,"balances":[{"memberId":...,"userId":...,"userName":"Phase 5 QA","userEmail":...,"role":"OWNER","balance":0}]}`; `GET /trips/:id/summary` 200 (`totalSpent:10000`, one shared-expense recent event). Scope note: single-member journey only — second member, all six event types, settle suggestion and ledger UI not yet run. |
| LQ-10 | LIVE | **PASS** (API half) | 2026-12-17 live API after production demo seed: `POST /auth/login` as `demo@tally.app` → 200 with access + refresh tokens; `GET /trips` → 200, `Kandy Weekend — demo` (`cmxrunn0k0008czg8jkyxzxii`), status `ARCHIVED`, LKR, 5 members, 9 events; `POST /trips/:id/events/shared-expense` → 409 `Trip is archived and read-only`; `GET /trips/:id/summary` → 200 `totalSpent: 8100000` (Stay 5,000,000; Food 1,350,000; Transport 1,000,000; Activities 750,000). Browser half — archived read-only banner, hidden write controls, rendered seeded content — pending. |
| LQ-11 | LIVE | **PENDING** | Live execution in WP3 |
| LQ-12 | LIVE | **PENDING** | Live execution in WP3 |
| LQ-13 | LIVE | **PENDING** | Depends on WP1 cold-start notice being deployed |
| LQ-14 | LIVE | **PENDING** | Automated live pass plus maintainer device checks below |
| LQ-15 | LIVE | **PENDING** | Live execution in WP3 |
| LQ-16 | LIVE | **PENDING** | Live execution in WP3 |
| LQ-17 | LOCAL | **PENDING** | Local stack only (backend stopped); intentionally not against production |

## Results — Maintainer human checks (A.3 / L-5)

| ID | Scope | Result | Evidence / notes |
|---|---|---|---|
| SR-01 | MAINTAINER | **PENDING** | Maintainer run on deployed app |
| SR-02 | MAINTAINER | **PENDING** | Maintainer run on deployed app |
| SR-03 | MAINTAINER | **PENDING** | Maintainer run on deployed app |
| SR-04 | MAINTAINER | **PENDING** | Maintainer run on deployed app |
| SR-05 | MAINTAINER | **PENDING** | Maintainer run on deployed app |
| VC-07 | MAINTAINER | **PENDING** | Real phone / iOS Safari |
| VC-08 | MAINTAINER | **PENDING** | Real notched landscape device |
| VC-09 | MAINTAINER | **PENDING** | Real iOS Safari |
| N-07 | MAINTAINER | **PENDING** | 844×390 landscape confirmation on real device |

## Findings summary

No Phase 5 findings logged yet. WP0 local gates, WP3 Stage B deploy pipeline
(run 50113489192), parallel CI (run 50113489223) and the automated live
API/security spot checks were green. The production demo seed is complete and
the LQ-10 API half passes; its browser half plus the remaining live cases
(browser UI journey, throttling 429 edge, masked 5xx genuine case, maintainer
human checks) stay PENDING. Log any defect in [FIX_PLAN.md](FIX_PLAN.md).

## Re-test log

- **2026-12-17 — Finding 1 (refund trigger advisory lock): VERIFIED LIVE.**
  Deploy run [50121334056](https://github.com/Hirushikanth/Tally/actions/runs/50121334056)
  applied migration `20261218000000_refund_trigger_advisory_lock` (14
  migrations) and deployed the hotfix; live refund sequence 201/201/400 with
  zero-sum ledger. See "Refund hotfix — live verification (2026-12-17)".
