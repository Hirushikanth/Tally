# Manual Test Report — Tally Phase 5 (Launch Readiness)

**Plan:** [MANUAL_TEST_PLAN.md](MANUAL_TEST_PLAN.md)
**Build under test (live):** deployed v1.1.0 stack; release from `main` @
`ba149df` (PR #37, run 50113489192), refund hotfix @ `ebffdc7` (PR #39), final
SPA fallback / deep-link fix from `main` @ `749e58a` (PR #47, deploy run
[50134631637](https://github.com/Hirushikanth/Tally/actions/runs/50134631637)).
**WP0 baseline build:** local `feat/phase5-launch-readiness` from `Dev` at
`1507279` (local only; not live verification).
**Date started:** 2026-12-17.
**Date executed:** baseline local gates 2026-12-17; live pipeline + automated
API/security spot checks 2026-12-17 (17:25–17:32 UTC); live UI browser
journey + Sentry dashboard check 2026-12-17 (18:21–18:50 UTC); final deploy +
deep-link re-verification 2026-12-17 (19:09–19:16 UTC). Maintainer human
checks remain pending.
**Tester:** agent (baseline local gates; live API/security automation; live
browser journey in Edge on macOS via the browse extension; Sentry dashboard;
final deploy + deep-link re-verification) and maintainer (screen-reader/device
cases pending).
**Verdict:** **PARTIAL** — deploy pipeline green (final deploy run 50134631637
on `main` @ `749e58a`) and automated live API/security cases (including the
LQ-10 API half after production demo seeding) PASS; live browser run: LQ-08
(after final deploy — deep links and reloads now PASS), LQ-09, LQ-10 (browser
half), LQ-11, LQ-12, LQ-14, LQ-15, LQ-16 PASS; LQ-13 not observed after a
~16-minute idle attempt (request chain completed in ~6.4 s, below the 8 s
notice threshold) or during the final deep-link pass; LQ-07, LOCAL-only LQ-17
and all maintainer cases remain PENDING.

## Environment (WP0 baseline + live verification)

| Item | Value |
|---|---|
| OS | macOS (darwin) |
| Node | v24.22.1 (`.nvmrc` = 24) |
| pnpm | 10.33.2 |
| Database (local) | local PostgreSQL 16 on `localhost:5432`, database `tally_dev` |
| Live stack | v1.1.0 — SPA `https://tally-spa.vercel.app`, API `https://tally-api-f95d.onrender.com`, PostgreSQL on Neon |
| Browser (live UI run) | Microsoft Edge (Chromium) on macOS via browse extension; live viewports 1440×900, 820×1180, 390×844 (light + dark); axe-core 4.14.1 injected in the real page |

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

## Final deploy + deep-link re-verification (2026-12-17)

- **Merge:** PR #47 (`Dev` → `main`), `main` @
  `749e58a214adb4b52d4e039e39a248e0d244aa48` (SPA fallback rewrite).
- **Deploy workflow run:**
  [50134631637](https://github.com/Hirushikanth/Tally/actions/runs/50134631637)
  — **SUCCESS** (19:09:25–19:11:54 UTC; deploy job 2m26s).
  - **Migrations (owner connection):** `prisma migrate deploy` — `14
    migrations found in prisma/migrations`, **"No pending migrations to
    apply."** (clean no-op; no new migration).
  - **Render:** deploy `dep-dci36uugekts73bu0q0g` triggered 19:09:47 UTC;
    reached `live` on attempt 8 (19:10:59 UTC); `/health` healthy after 10 s.
  - **Vercel:** production deploy
    `https://tally-ifgoymd7a-hirushi123m-gmailcoms-projects.vercel.app` ready
    in 26 s, aliased to `https://tally-spa.vercel.app`; serves `main` @
    `749e58a`.
  - **Live smoke:** "Smoke journey passed: register -> trip -> expense ->
    balances" (19:11:51 UTC).
- **CI workflow run on the same commit:**
  [50134631660](https://github.com/Hirushikanth/Tally/actions/runs/50134631660)
  — **SUCCESS** (completed 19:15:40 UTC).
- **Curl checks (2026-12-17 ~19:12 UTC):**
  - SPA client routes `/`, `/trips`, `/login`, `/trips/some-id`, `/settings`,
    `/auth/reset-password` → **200 `text/html`** serving the SPA `index.html`
    (same ETag `02fb5c3f...` as `/`); non-root routes previously returned 404.
  - Static files `/theme-init.js` and `/assets/index-C91AALLx.js` → **200**
    `application/javascript` (unaffected).
  - `/api/health` via the SPA origin → **200** (proxy preserved).
  - CSP on `/` and `/trips` identical to the strict policy in
    `frontend/vercel.json`.
- **Edge browser re-verification (2026-12-17 19:13–19:16 UTC):**
  - Direct `https://tally-spa.vercel.app/trips` → HTTP 200, SPA loaded
    ("Your Trips — Tally"); hard reload on `/trips` stayed in the app. With
    `tally-auth` cleared (unauthenticated), `/trips` landed on `/login` (200,
    "Sign in — Tally") — client redirect, not 404.
  - One auth call: demo login (`demo@tally.app`) → **200**, landed `/trips`
    in ~2.7 s.
  - Opened archived demo trip `Kandy Weekend — demo` →
    `/trips/cmxrunn0k0008czg8jkyxzxii`; hard reload → **200**, reloaded in
    place at the same URL, title "Kandy Weekend — demo — Tally", archived
    banner "This trip is archived and read-only" visible, demo dashboard
    intact. Evidence screenshot:
    [`deeplink-reload-archived-demo-2026-12-17.png`](deeplink-reload-archived-demo-2026-12-17.png).
  - Nested routes `/trips/cmxrunn0k0008czg8jkyxzxii/expenses` and
    `/trips/cmxrunn0k0008czg8jkyxzxii/balances` reloaded in place (200,
    archived banner, zero write controls); no production writes made.
  - **LQ-13:** no slow-request notice appeared during login/reloads (login
    ~2.7 s, reload ~3.8 s; a post-login reload issued 28 requests with 0
    failures and none >1.5 s) → remains **PENDING** (not triggered naturally).
- **Post-deploy health:** `GET /health` → **200** `{"status":"ok"}`;
  `GET /health/ready` → **200** `database: up`.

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
| LQ-08 | LIVE | **PASS** (API + browser; re-verified live after final deploy) | API half: register 201 (`qa-phase5+1797528597@example.com`), login 200, uppercase-email login 200. Original browser run 2026-12-17: registered `qa-phase5-ui+1797531691@example.com` via UI; uppercase-email login → 200 (stored user normalized lowercase); sign out called `POST /api/auth/logout` 200, cleared `tally-auth` and redirected `/login`. **Finding 2 (deep-link/reload 404 on non-root SPA routes)** was fixed by the catch-all `/(.*)` → `/index.html` rewrite in `frontend/vercel.json` (after the `/api/:path*` rewrite) and **verified live after deploy run [50134631637](https://github.com/Hirushikanth/Tally/actions/runs/50134631637) on `main` @ `749e58a` (2026-12-17 19:12–19:16 UTC):** curl `/trips`, `/login`, `/trips/some-id`, `/settings`, `/auth/reset-password` all **200 `text/html`** serving the SPA `index.html` (same ETag as `/`); `/theme-init.js` and `/assets/index-C91AALLx.js` still **200** static JS; `/api/health` through the SPA origin **200**; CSP on `/` and `/trips` identical to `frontend/vercel.json`. Edge (real browser): direct `/trips` loaded the app (HTTP 200); unauthenticated `/trips` (after clearing `tally-auth`) landed on `/login` (200, SPA); hard reload on `/trips` stayed in the app; demo login (`demo@tally.app`) landed `/trips` (~2.7 s); opened `Kandy Weekend — demo` → `/trips/cmxrunn0k0008czg8jkyxzxii` and hard-reloaded there → **200**, app reloaded in place at the same URL with the archived banner; nested `/trips/cmxrunn0k0008czg8jkyxzxii/expenses` and `/trips/cmxrunn0k0008czg8jkyxzxii/balances` also reloaded in place (200, archived banner, zero write controls). Evidence screenshot: [`deeplink-reload-archived-demo-2026-12-17.png`](deeplink-reload-archived-demo-2026-12-17.png). |
| LQ-09 | LIVE | **PASS** (API + browser) | API half recorded above. Browser run: created trip `Phase 5 Live UI Journey` (`cmxrw2bob0017g120ludhbf5e`, LKR), added second account QA UI Two, then added all six event types via UI: shared expense Rs 1,000 EQUAL Food (`Live journey dinner`), loan Rs 300, repayment Rs 100, settlement Rs 200, refund Rs 100 of the dinner, adjustment +Rs 50/−Rs 50. Balances page +Rs 500 / −Rs 500 (`The group nets to Rs 0`); ledger showed 6 money movements (one of each type) ending +Rs 500; settle-up showed `QA UI Two pays QA UI One Rs 500`; dashboard summary/recent loaded (`Spent together Rs 900`, Food Rs 900, latest events). Every entry reflected; debit = credit. |
| LQ-10 | LIVE | **PASS** (API + browser) | API half recorded above. Browser run (logged in as `demo@tally.app`): trips list shows archived demo card; dashboard renders banner `This trip is archived and read-only`, 5 travelers, 9 expenses, Spent together Rs 81,000, You owe Rs 17,200, categories Stay 50,000 / Food 13,500 / Transport 10,000 / Activities 7,500, balances Amaya +12,400, Nimal +4,800, Kasun 0, Tharindu 0, Demo User −17,200 (nets to 0). Zero write controls on dashboard/expenses/settle (no Add expense, More actions, or Record payment; shared-expense details modal shows no Refund button despite refundable balance). Reads work on expenses, balances, settle up and ledger; direct browser-session `POST /api/trips/cmxrunn0k0008czg8jkyxzxii/events/shared-expense` → **409** `Trip is archived and read-only` with `requestId` (not 500). |
| LQ-11 | LIVE | **PASS** (browser + live server) | As QA UI Two (non-owner, owes Rs 500): direct browser-session `POST .../members/leave` → **400** `Cannot leave this trip with a non-zero balance. Settle your balance first.` (`requestId` present); Leave trip dialog showed guidance `Your balance must be settled first... (currently − Rs 500)` and Leave button disabled. Settled via Settle up `Record payment` (QA UI Two pays QA UI One Rs 500) → `Everyone is square`; Leave dialog had no warning and Leave enabled; Leave succeeded → `/trips` showed `No trips yet`. DB trigger itself not re-proven live (already deployed/tested locally); UI + live server rejection verified. |
| LQ-12 | LIVE | **PASS** | After >16 min idle (access token expired), navigating to Settings fired `GET /api/auth/security-questions` **401** (1.04 s) → `POST /api/auth/refresh` **200** (4.68 s) → retried GET **200** (0.68 s), silently with no redirect/prompt. Sign out cleared `tally-auth` (logout 200 captured); replaying the stashed refresh token against `POST /api/auth/refresh` → **401** `Invalid refresh token` with `requestId`. Concurrent replay-grace edge not exercised. |
| LQ-13 | LIVE | **PENDING** (attempted, notice not observed) | Attempted after ~16 min idle (last API call 18:31 UTC, trigger 18:47 UTC): Settings navigation completed the 401 → refresh → retry chain in ~6.4 s total (see LQ-12), never exceeding the 8 s threshold; no slow-request notice appeared. Re-checked during the final deep-link pass 2026-12-17: no request visibly exceeded 8 s and no notice appeared (login ~2.7 s, reload ~3.8 s; post-login reload 28 requests, none >1.5 s). Copy/notice and cold-start >8 s recovery remain unverified live. |
| LQ-14 | LIVE | **PASS** | Edge 1440×900 / 820×1180 / 390×844, light + dark, across trips, dashboard, expenses, balances, settle, ledger, settings: **48 layout checks, zero horizontal overflow**. Add-expense modal: 30 Tab + 8 Shift+Tab all stayed inside dialog, background `inert`, Escape closed it and focus restored to the trigger. Mobile More sheet at 390×844: `role=dialog`, `aria-modal=true`, bottom-anchored 390×616, focus trap, Escape restores focus to More. Keyboard Tab shows solid 2 px visible focus outline. Emulated 390 coarse-pointer touch audit: all visible interactive controls ≥44 px (only the visually-hidden 43 px skip-link excluded). Maintainer real-device checks remain PENDING below. |
| LQ-15 | LIVE | **PASS** | Real Edge + axe-core 4.14.1 (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`) on live origin: login light/dark 0 violations (22 passes, 1 incomplete each), trips list dark 0 (18/1), archived demo dashboard light and dark 0 (25/1 each), active QA dashboard light 0 (23/1). **0 critical/serious, 0 violations total.** |
| LQ-16 | LIVE | **PASS** | Edge `prefers-reduced-motion: reduce` on live dashboard: only page-transition element kept an animation name with computed duration `1e-05s`, opacity 1, transform identity, transition duration `1e-05s`; content visible and usable (no entrance/exit animation). |
| LQ-17 | LOCAL | **PENDING** | Local-only case (local stack with backend stopped); not run in this live pass per plan — production was not stopped or tested for error states. |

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

## Sentry dashboard check (2026-12-17, live dashboard via Edge)

Checked org `tally-rz` after the deploys (no DSNs/secrets recorded here; no
fake errors triggered).

- **`tally-api` (project `4512618094723072`) — receiving live data.**
  - Project dashboard 14D: **70 total transactions**; Explore → Traces (24H)
    showed **~266 spans** with latest samples from this live session
    (`GET /trips/*/ledger/balances`, `2min ago` at 18:33 UTC).
  - Releases: **`ebffdc757a45`** (listed 24 min ago, hotfix deploy 18:06 UTC)
    and **`ba149df54523`** (listed 2 hours ago, release deploy 17:25 UTC), both
    `tally-api`, 24h adoption **47% / 53%**, crash-free rate **100%**, 0
    crashes, 0 new issues.
  - Issues **0** / All Errors (24H) **0** / Logs not configured; **no
    `sentry_sdk.init` boot/startup event is visible** in Issues or Errors.
    The NestJS code only calls `Sentry.init` without an explicit boot message;
    the boot-event claim therefore remains **unverified** (data flow and
    release adoption are confirmed, boot issue is not).
- **`tally-spa` (project `4512618097344512`) — no events visible.**
  - Project dashboard: Number of Errors **0**, All Issues **0**, no releases,
    no sessions/transactions; All Errors (24H) no results. No deliberate
    frontend render error was triggered, so SPA event delivery is **not
    confirmed by a received event** (DSN setup only).

## Findings summary

Existing Finding 1 (refund trigger advisory lock) was fixed and verified live
2026-12-17 (deploy run 50121334056). Finding 2 (SPA deep-link/reload 404 on
Vercel client routes — `/login`, `/trips`, etc.) was fixed via the SPA
fallback rewrite in `frontend/vercel.json` and **verified live 2026-12-17** in
final deploy run [50134631637](https://github.com/Hirushikanth/Tally/actions/runs/50134631637)
(`main` @ `749e58a`): non-root routes serve 200 SPA HTML, Edge deep-link
reloads complete in place, static assets and the `/api` proxy are unchanged;
**LQ-08 is now PASS**. LQ-13 (cold-start notice) was attempted but not
observed and remains PENDING; LQ-07, LOCAL-only LQ-17 and all maintainer human
checks remain PENDING. Log any defect in [FIX_PLAN.md](FIX_PLAN.md).

## Re-test log

- **2026-12-17 — Finding 1 (refund trigger advisory lock): VERIFIED LIVE.**
  Deploy run [50121334056](https://github.com/Hirushikanth/Tally/actions/runs/50121334056)
  applied migration `20261218000000_refund_trigger_advisory_lock` (14
  migrations) and deployed the hotfix; live refund sequence 201/201/400 with
  zero-sum ledger. See "Refund hotfix — live verification (2026-12-17)".
- **2026-12-17 — Finding 2 (SPA deep-link 404): VERIFIED LIVE.** Deploy run
  [50134631637](https://github.com/Hirushikanth/Tally/actions/runs/50134631637)
  (`main` @ `749e58a`) deployed the SPA fallback rewrite; `/trips`, `/login`,
  `/trips/some-id` return 200 SPA HTML and Edge deep-link reloads on
  `/trips/cmxrunn0k0008czg8jkyxzxii` and nested routes reload in place.
  LQ-08 → PASS. See "Final deploy + deep-link re-verification (2026-12-17)".
