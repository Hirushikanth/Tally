# Manual Test Report — Tally v1.1 Phase 1

**Plan:** `docs/testing/manual/phase-1/MANUAL_TEST_PLAN.md` (untracked working copy)
**Build under test:** `feat/v1.1-phase1-remediation`, HEAD `9a474be` + uncommitted working-tree fixes (refresh replay grace, backend `dev` script, manual-plan corrections)
**Test date:** 2026-12-16
**Tested by:** OpenCode (AI manual-testing agent)
**Environment:** Local development only
- Dev stack: `http://localhost:5173` + `http://localhost:3000` (Node v24.22.1 for dev, PostgreSQL 16.14 Homebrew, database `tally_dev`)
- Compose stack: `http://localhost:8080` (Docker Compose, API `NODE_ENV=production`, PostgreSQL 16 on `localhost:5433`)
- Browser: Chromium 159.0.8154.6 via Playwright 1.66.0, headless
- OS: macOS 27.2.1

---

## Overall verdict

**Ready for Phase 1** — all 36 cases pass after the fixes below. The fixes are currently **uncommitted** in the working tree on top of `9a474be`; review/commit them before release.

Implemented fixes and re-verification:

1. **T24 (P1.2E) — Concurrent refresh family revocation fixed.** Added a configurable replay grace window (`REFRESH_REPLAY_GRACE_MS`, default `10000` ms) for recently rotated tokens: a duplicate refresh inside the window returns `401` without revoking the family, so the winning child token stays valid. Outside the grace window (or for tokens revoked by logout/password change/reset, which have no `replacedByTokenId`), replay still revokes the family. Re-test: 10/10 exact two-concurrent-curl runs returned `200`/`401` with the winning token refreshing to `200`; the 50 ms-delayed duplicate returned first `200`, second `401`, and winner refresh `200`; T23 grace/outside-grace flow passed; T22 silent refresh passed.
2. **Setup/developer experience fixed:** added `"dev": "nest start --watch"` to `backend/package.json`. Re-test: `pnpm dev` from the repository root started both backend (`:3000`, `/health` 200) and Vite (`:5173`, 200).
3. **T10 manual plan corrected (no product change):** updated `docs/testing/manual/phase-1/MANUAL_TEST_PLAN.md` B2/T10 to the actual fixture balance `-150` (`-100` from `mt-event` + `-50` from `mt-adjust`); the database trigger still blocks the leave and leaves `leftAt` unchanged.

Automated re-verification: backend unit tests 80/80 passed; backend integration tests 85/85 passed (includes strengthened concurrent-refresh and replay-grace tests); backend e2e tests 49/49 passed; backend lint and build passed.

`Phase 1 manual verification: PASS — commit 9a474be + uncommitted working-tree fixes, tested by OpenCode, date 2026-12-16.`

---

## Setup notes

- Clean dev database reset and `prisma migrate deploy` applied **12 migrations**; `prisma migrate status` reported `Database schema is up to date!`.
- Created all six section C accounts through the `/register` UI; each redirected to `/login` with `Account created — sign in to continue.`
- D1 baseline trip `Phase1 Main Trip` created through the UI with Bob (MEMBER), Charlie (VIEWER), and the Rs 3,000 `Hotel` expense split equally. Overview/balances/settle-up showed Alice `+ Rs 2,000`, Bob `- Rs 1,000`, Charlie `- Rs 1,000`; settle suggestions Bob→Alice `Rs 1,000`, Charlie→Alice `Rs 1,000`.
- D2 shell setup created `Leave Lab`, `Archive Lab`, `Refund Lab`, `Adjustment Lab`; all five trip IDs and three event IDs were non-empty.
- Port 5173 was initially occupied by an unrelated PDSMS Vite server, which was stopped to run Tally on the planned port.
- Compose stack built and started healthy (`db`, `backend`, `frontend`); B2 database fixture inserted with `COMMIT`.
- Vite dev server sends no CSP header (as expected); Sentry disabled without a DSN (as expected).

---

## Section F — Results

| Case | Result | What you saw (expected vs actual) | Evidence |
|---|---|---|---|
| T1 Unknown-email recovery | Pass | Expected heading/subtitle, inline `No account was found with this email`, stays on `/forgot-password`, HTTP 200 `{"found":false,"questions":[]}`. All matched. | Playwright: URL stayed `http://localhost:5173/forgot-password`; response `POST /api/auth/forgot-password 200 {"found":false,"questions":[]}`. |
| T2 Existing-account questions | Pass | Expected `Answer your security questions`, `For tally.rita@example.com`, both real questions, two `Your answer` inputs, `Continue`, `Use a different email`; network `found:true`. All matched. | Response: `{"found":true,"questions":[{"id":"cmxptih3q000aczp04v6nj6m5","question":"In which city were you born?"},{"id":"cmxptih3q000bczp04gy96zqw","question":"What was the name of your first pet?"}]}`. |
| T3 Wrong recovery answers inline | Pass | Expected inline `Invalid email or security answers`, stays on `/forgot-password`, only `POST /api/auth/verify-answers` 401, then client validation `An answer is required` with no request. All matched. | URL stayed `/forgot-password`; request list after wrong answers only `POST /api/auth/verify-answers 401`; empty-answer submit produced validation with 0 requests. |
| T4 Recovery happy path / revoke sessions | Pass | Expected new-password heading/subtitle/fields, then `Password updated` + subtitle + `Sign in`, old password `Invalid credentials`, new password reaches `/trips`, old refresh token 401 `Invalid refresh token`. All matched. | Login old password 401; new password landed `/trips`; `req POST /auth/refresh` with old token returned `HTTP 401 {"message":"Invalid refresh token",... requestId":"e202c422-fedb-4048-9015-73d165163b68"}`. |
| T5 Partial / duplicate / unknown / wrong answers | Pass | All five requests returned HTTP 401 `Invalid email or security answers`; no `resetToken` returned. | All five curl responses HTTP 401; requestIds `54caa9f0…`, `08f3a216…`, `e5671680…`, `cc1daa32…`, `be87bdd0…`. |
| T6 Reset token single-use / concurrency | Pass | First reset 200 `{"success":true}`; replay 401 `Invalid or expired reset token`; old/replay passwords rejected; concurrent resets gave `401` and `200` (winner `ConcurrentPassB2`), winner-only login 200; supersede old token 401, newer token 200. | Concurrent codes `401`/`200`; winner login HTTP 200, loser login HTTP 401 `Invalid credentials`; supersede outputs 401 then 200. |
| T7 Settings security questions | Pass | Expected cards and original questions, wrong-password alert `Current password is incorrect`, correct save `Security questions updated.`, form reset, reload shows new questions, same-question client validation `Choose two different security questions` with no request. All matched. | After reload `CURRENTLY SET UP:` showed `In which city were you born? \| What was the name of your elementary school?`; duplicate-question submit had `requests: []`. |
| T8 Add-member uniform failure | Pass | Ghost and existing active Charlie both showed `User could not be added to this trip`, modal stayed open (both HTTP 409); Evan add succeeded (HTTP 201), modal closed, Evan appeared with balance 0 and trip showed 4 travelers. | POST `/members` responses: ghost `409`, Charlie `409` same message, Evan `201`; UI toast `tally.evan@example.com added to trip!`. |
| T9 Leave non-zero blocked | Pass | Balances `totalSum: 0`, Alice `+50000`, Bob `-50000`; Bob leave returned HTTP 400 exact message; Bob remained active. | `HTTP 400 {"message":"Cannot leave this trip with a non-zero balance. Settle your balance first.",... requestId":"310a0433-c950-4b4b-938e-01cb24021014"}`; members still `[alice, bob]`. |
| T10 DB trigger blocks non-zero leave | Pass | Trigger blocked the update and `leftAt` stayed null. Fixture gives `mt-member-b` balance `-150` (event `-100` plus adjustment `-50`); manual plan B2/T10 updated to expect `-150`. Re-verified actual error: `Accounting invariant violation: member mt-member-b cannot leave trip mt-trip with non-zero balance (balance: -150).` | psql exit 1 with that error; `SELECT id, "leftAt" IS NULL` returned `mt-member-b\|t`. |
| T11 Leave at zero succeeds / totalSum 0 | Pass | Settlement HTTP 201; balances Bob `0`; Bob leave HTTP 200 with `leftAt`; Bob absent from members/balances, `totalSum: 0`; former member GET trip returned HTTP 404 `Trip not found`. All matched. | Settlement HTTP 201; leave response had `leftAt":"2026-12-16T07:41:41.802Z"`; final GET trip HTTP 404. |
| T12 Owner cannot leave | Pass | HTTP 400 exact message. | `{"message":"The trip OWNER cannot leave. Transfer ownership or archive the trip first.",... requestId":"e7ffbaf4-238d-4e65-8121-d39336c99836"} HTTP 400`. |
| T13 Archived trip all writes 409 | Pass | Bob archive 403 exact message; Alice archive 200 `ARCHIVED` twice (idempotent); all seven writes (shared-expense, loan, cash-movement, refund, adjustment, add member, leave) returned 409 `Trip is archived and read-only`; events total remained 1, members 2, all six read routes 200. | Seven write checks each HTTP 409 with exact message; reads all `200`; `{total:1, types:["SHARED_EXPENSE"]}`; members length `2`. |
| T14 Archived badge / UI write toast | Pass | `/trips` showed `ARCHIVED`/`Archived` section containing `Archive Lab`, active badges, no `Settled`; all five trip pages readable; Add member showed `Trip is archived and read-only` and modal stayed open. | Playwright body text confirmed Archived section, no `Settled`; add-member toast matched and `#member-email` stayed present. |
| T15 `SETTLED` removed | Pass | Enum `{ACTIVE,ARCHIVED}`; grep produced `no SETTLED in app source`; UI showed only Active/Archived. | `psql`: `{ACTIVE,ARCHIVED}`; `grep -Rn "SETTLED" ...` → `no SETTLED in app source`. |
| T16 Refund allowed/disallowed sources | Pass | Partial refund 201 `REFUND` amount 50000, `refundOfId` matched source, metadata `{refundedOfId, refundedAmount:100000}`, balances Alice `+25000`/Bob `-25000`; loan 201 `LOAN` postings Bob `+40000`/Alice `-40000`; loan refund 201 amount 20000 proportional postings; refund of REFUND and SETTLEMENT both 400 exact message; totalSum stayed 0. | Partial/loan/loan-refund JSON matched; disallowed types both `HTTP 400 {"message":"Refunds are only allowed for SHARED_EXPENSE or LOAN events"}`; balances sum 0. |
| T17 Refund caps | Pass | Over-cumulative 50001 → 400 exact cumulative message; exact remaining 50000 → 201; one more → 400 same cap message; 40001 single loan refund → 422 `Refund amount cannot exceed original amount`. | Responses: `HTTP 400` cumulative `(100000)`; `HTTP 201`; `HTTP 400` cumulative; `HTTP 422 {"message":"Refund amount cannot exceed original amount"}`. |
| T18 Refund cross-trip 404 | Pass | Both cross-trip and missing-event refunds returned 404 with `Original business event <id> not found in this trip`; ADJ events total remained 0. | IDs `cmxptkok60026czp0r4igp3x1` and `missing-event-id` both included in messages; `total: 0`. |
| T19 Raw SQL refund/posting DB guards | Pass | All four raw SQL statements failed with exact expected messages; no rows persisted; member stayed in `mt-trip`. | psql exits 3/3/3/1; verified counts `0\|0` and member `tripId=mt-trip`. |
| T20 Adjustment derived amount | Pass | API 201 `ADJUSTMENT` amount `90000`, metadata allocations matched postings; balances `totalSum:0` Alice `60000`, Bob `30000`, Charlie `-90000`; caller-supplied `amount` → 400 `["property amount should not exist"]`, event total stayed 1. UI row `Manual balance correction`, `Adjustment`, `recorded by Alice Owner`, `Rs 900`; modal `Adjustment details` with Alice `+ Rs 600`, Bob `+ Rs 300`, Charlie `− Rs 900` and total `Rs 900` (section label uppercase via CSS). | API JSON matched; rejected request HTTP 400; UI screenshots `/tmp/tally-evidence/t20_ui_modal.png`; inner text contained all required amounts and `APPLIES A BALANCE ADJUSTMENT OF`. |
| T21 Adjustment validation / roles | Pass | Unbalanced adjustment 422 `Postings do not balance: sum is 5000 (expected 0)`; Bob MEMBER adjustment 403 `Insufficient permissions. Required: ADMIN, your role: MEMBER`; total events stayed 1. | Both statuses/messages matched; final events total `1`. |
| T22 Silent SPA refresh | Pass | `tally-auth` had token/refreshToken/isAuthenticated/email; after replacing token with `broken-token` and reloading `/trips` stayed signed in; network `GET /api/trips 401 → POST /api/auth/refresh 200 → GET /api/trips 200`; token replaced and refresh token rotated. | Playwright storage before/after and network sequence matched; final URL `/trips`. |
| T23 Refresh replay family revocation | Pass | Updated for replay grace: A1 rotated to A2; immediate replay A1 → 401 (grace, family not revoked); A2 rotated to A3 → 200; after `sleep 11` (> default 10 s grace) replay A1 → 401 and family revoked; A3 → 401; separate B1 login refreshed 200 with new B2 ≠ B1. | Immediate replay requestId `479dacb9-677a-48fb-99e4-f67e324dc3de`; post-grace A1 replay `ab593172-55cf-4729-b7d2-a1a0a3198ed5` revoked family; A3 401 `0b3ac6ad-8491-4b14-81e3-fda0d0af4ab5`; B1 200. |
| T24 Concurrent refresh single winner | Pass (after fix) | Re-test with replay grace: 10/10 exact two-concurrent-curl runs returned one 200 + one 401, exactly one active child, and winning-token refresh returned 200; 50 ms-delayed duplicate returned first 200, second 401, and winner refresh 200. (Original pre-fix failure is recorded below for history.) | Loop `iter1..iter10 codes=401/200 winner_refresh=200`, `fail=0`; delayed `first=200 second=401`, winner refresh HTTP 200. Integration suite now asserts exactly one active child and winner refresh 200. |
| T25 Change password revokes other sessions | Pass | UI showed `Password changed.`, form reset, tokens rotated, browser stayed signed in and survived `/trips` reload; API `DANA_OTHER` refresh 401; old password 401; new password login 200; new token refresh 200. | Playwright status/token rotation confirmed; `req` outputs matched all statuses/messages. |
| T26 D1 triggers / conditional revoke | Pass | Posting update/delete and BusinessEvent update/delete all rejected with exact immutability errors; rows unchanged; no `app_runtime` role initially; rolled-back role-present migration produced `t`/`f`/`f`/`f`/`f`; role absent after rollback. | psql errors matched; privilege row `t \| f \| f \| f \| f`; role query 0 rows before/after. |
| T27 D2 BalanceSnapshot removed | Pass | Compose DB `to_regclass` blank and `\dt` has 10 tables with no `BalanceSnapshot`; removed endpoint 404 exact message; balances `totalSum:0` Alice `+200000`, Bob `-100000`, Charlie `-100000`, Evan `0`; UI showed `Should receive + Rs 2,000`, `Owes − Rs 1,000`, Evan `Settled up Rs 0`; grep no snapshot references. | psql table list, HTTP 404 `Cannot POST /trips/.../ledger/rebuild-snapshots`, balances JSON, UI screenshot `/tmp/tally-evidence/t27_balances.png`. |
| T28 D3 Node 24 / Dockerfiles | Pass (env note) | `.nvmrc` `24`, engine `>=24`, both backend stages and frontend builder `node:24-alpine`, CI/deploy `node-version: 24`, Compose API `v24.24.0`, health HTTP 200. Note: shell default `node` was `v25.8.2`; Node `v24.22.1` is installed and was used for the dev stack. | `backend/Dockerfile` lines 4/21 `node:24-alpine`; `frontend/Dockerfile` line 4; workflows lines 49/56; `docker compose exec backend node --version` → `v24.24.0`. |
| T29 CSP headers on nginx + Vercel match | Pass | All five requests (`/`, `/theme-init.js`, `/favicon.svg`, hashed JS, `/trips/deep-link`) returned HTTP 200 with exact CSP; cache-control matched (`no-cache`, `public,max-age=86400`, `immutable 31536000`); Vercel and nginx single-line policies identical. | Full CSP output matched expected string; comparison printed `IDENTICAL`; asset `/assets/index-BC31OOVU.js`. |
| T30 SPA under CSP / external theme | Pass | `/` redirected to `/login`; no console/page/CSP violations; `<head>` had `<script src="/theme-init.js">` before module script; 0 inline scripts and 0 inline event handlers; document CSP present; `/theme-init.js` and assets 200; dark/light reloads set `dataset.theme` with no violations; after Compose registration/login `tally-auth` readable in JS. | Playwright console `[]`, pageerrors `[]`, head scripts `[<script src="/theme-init.js">, <script type="module" ... src="/assets/index-BC31OOVU.js">]`; theme `dark`/`light`; localStorage length 445. |
| T31 CSP docs / smoke checks / trade-off | Pass | `SECURITY.md` P1.3A documents external theme script, style-src split, Sentry wildcards, hardening directives, nginx inheritance gotcha, localStorage trade-off; `DEPLOYMENT.md` has CSP smoke curl checks and custom Sentry `connect-src` note; `csp.test.ts` asserts configs and passed 3/3. | Inspected docs lines 101–160 (`SECURITY.md`) and 130–190 (`DEPLOYMENT.md`); `vitest run src/lib/csp.test.ts` → 3 passed. |
| T32 Production `NODE_ENV=production` | Pass | Compose backend `NODE_ENV=production`, `PORT=3000`; `render.yaml` sets production; Dockerfile `ENV NODE_ENV=production`; Compose file sets production; both health endpoints HTTP 200 `status:"ok"` (ready DB up). | `printenv` values, grep outputs, health JSON/HTTP 200. |
| T33 Production auth throttling 429 | Pass | Attempts 1–5 HTTP 401 `Invalid credentials` with `X-RateLimit-Limit-auth: 5` and remaining 4→0; attempt 6 HTTP 429 `ThrottlerException: Too Many Requests` with `Retry-After-auth: 60`. | Backend restarted to clear counters first; headers captured per attempt (e.g. attempt 1 `X-RateLimit-Remaining-auth: 4`, attempt 6 `Retry-After-auth: 60`). |
| T34 Dev auth throttling skipped | Pass | Attempts 1–6 all HTTP 401 `Invalid credentials` (no 429); header check showed `X-RateLimit-Limit: 100`, no `X-RateLimit-Limit-auth`. | All six summaries HTTP 401; header dump only `X-RateLimit-Limit: 100`, remaining 93, reset 60. |
| T35 Global throttling active / health skipped | Pass | Requests 98–100 returned 200, request 101 returned 429; next request body `ThrottlerException: Too Many Requests`; `/health` still returned 200. | Loop output `98:200 99:200 100:200 101:429`; next request HTTP 429 `requestId":"b66f82cb-433f-44bc-bdeb-49ea912bbc54"`; health `200`. |
| T36 Ops/security docs accurate | Pass | DEPLOYMENT and SECURITY document global 100/min disabled only in test, auth 5/min production-only for `AuthController` (20/min refresh/logout), `NODE_ENV=production` in Render/Dockerfile/compose, in-memory per-instance storage requiring Redis for horizontal scaling. D1 docs + RELEASE_CHECKLIST state triggers are guaranteed including owner/superuser, conditional REVOKE is defense in depth, no claim of unconditional revoke or production Neon verification; manual `\du`/`\dp` step documented. | Inspected `DEPLOYMENT.md` lines 60–105, `SECURITY.md` lines 68–101, `DECISIONS.md` D1, `RELEASE_CHECKLIST.md` lines 35–55. |

---

## Resolved failure details — T24 (history + fix verification)

- **Case:** T24 — Concurrent refresh of the same token allows exactly one winner `[API]`
- **Stack:** Dev stack (`http://localhost:3000`, `localhost:5173`), account `tally.dana@example.com`, trip/member IDs not applicable
- **Browser/OS:** N/A for API case; commands run on macOS 27.2.1, curl 8.7.1
- **Original failure (pre-fix, 2026-12-16T07:43:52Z):** exact two-concurrent-curl run returned codes `401`/`200`, then refreshing with the winning token returned `HTTP 401 {"message":"Invalid refresh token",...,"requestId":"7f0d0d5a-d58d-42d7-9a55-8177e37107f0"}`. Reproduced with second request 50 ms later: first `200`, second `401`, winner refresh `HTTP 401` (`requestId":"4e1bf060-6024-4a46-92a0-2cf96f874c82"`).
- **Cause:** loser arriving after the winner committed entered the `stored.revokedAt` reuse-detection branch and called `revokeFamily`, revoking the winner's newly issued child.
- **Fix:** `AuthService.refresh` now treats a rotated token (`replacedByTokenId` set) replayed within `REFRESH_REPLAY_GRACE_MS` (default 10 s) as a duplicate concurrent refresh: returns 401 without revoking the family. Outside grace, reuse detection still revokes the family. Logout/password change/reset/revoked-family tokens (no `replacedByTokenId`) get no grace.
- **Fix verification:** 10/10 concurrent runs passed with winner refresh 200; 50 ms-delayed duplicate passed with winner refresh 200; T23 grace + post-grace family revocation passed; backend integration tests 85/85 and unit tests 80/80 passed; lint and build passed. `pnpm dev` root startup verified with both servers listening.

---

## Not-defect / accepted boundaries confirmed

- Forgot-password reveals account existence and real question text (T1/T2) — accepted D6 behaviour.
- Add-member failure is uniform for unknown and already-active accounts; successful add proves the account exists (T8) — accepted D6 behaviour.
- Archived-trip buttons still open modals and the write is rejected with `Trip is archived and read-only` (T14) — expected Phase 1 behaviour.
- No UI exists for archive/leave/refund/adjustment (tested via API) — expected.
- Tokens remain readable in `localStorage` (T30) — documented accepted trade-off.
- Vite dev server sends no CSP (checked) — expected; CSP is tested on Compose nginx `:8080`.
- No `app_runtime` role in the local Compose database — expected; triggers still enforce immutability.
