# Manual Test Report — Tally v1.1.1

> **Repo path:** `docs/testing/manual/v1.1.1-release/MANUAL_TEST_REPORT.md`
> **Status:** opened 2026-12-18 (WP0). Results appended below as they happen,
> each labelled with its evidence kind. No case is pre-checked.

## Environment

- Branch `feat/v1.1.1` from `Dev` @ `e84f621`; working tree clean at WP0 start.
- Local: macOS (darwin), Node **v24.22.1** (`.nvmrc` = 24 via nvm on-disk
  install), pnpm 10.33.2, local PostgreSQL 16 (`tally_dev`).
- Deployed stack (for live cases only): SPA on Vercel, API on Render,
  PostgreSQL on Neon — currently running v1.1.0 (`v1.1.0` @ `749e58a`).

## WP0 baseline — local evidence only (2026-12-18)

Node **v24.22.1**, pnpm 10.33.2, local PostgreSQL 16 (`tally_dev`), branch
`feat/v1.1.1` @ `e84f621`, clean tree.

| Gate | Result |
|---|---|
| `pnpm install --frozen-lockfile` | pass — lockfile up to date, no install changes |
| `pnpm lint` | pass — backend ESLint and frontend oxlint |
| Backend posting-engine | **7 suites / 104 tests passed** |
| Backend integration | **6 suites / 95 tests passed** (real local PostgreSQL) |
| Backend e2e | **5 suites / 59 tests passed** (real local PostgreSQL) |
| Backend build | pass (`nest build`) |
| `prisma migrate status` | pass — **14 migrations found, database schema up to date** |
| `pnpm audit --prod` | exit 1 — **3 vulnerabilities, all high**: exactly the three documented v1.1.0 exceptions re-verified by GHSA ID and path (`zod` GHSA-mrhx-c7xc-m3w5 `backend>zod`, `deepmerge-ts` GHSA-ggr8-5vv4-36mx `backend>prisma>@prisma/config>deepmerge-ts`, `effect` GHSA-7589-6fvf-x4pw `backend>prisma>@prisma/config>effect`) — **no new or newly reachable advisory** |
| Frontend `test:coverage` | **54 files / 402 tests passed**; coverage **94.2% statements / 89.89% branches / 97.16% functions / 96.61% lines** |
| Frontend `build` | pass (`tsc -b && vite build`) |
| Frontend `check:bundle` | **WARN** (accepted posture) — total JS raw **564 kB** (warn >550 kB, fail >700 kB); initial-load **108.8 kB gzip** `[ok]` |
| Frontend Playwright e2e | **128 passed, 16 skipped** (27.6 s) against committed `darwin/` baselines — no visual diffs |

Baseline deltas vs v1.1.0: backend integration grew from 5 suites/88 tests to
**6 suites/95 tests** (additions landed on `Dev` after the v1.1.0 baseline was
recorded); every other gate matches the v1.1.0 numbers. No pre-existing
failure anywhere; no new dependency advisory. **WP0 acceptance met: the tree
is a clean baseline to implement against.**

## WP0 decisions recorded (2026-12-18, maintainer)

1. **SR-01–SR-05, VC-07/VC-09, VC-08/N-07: DEFERRED** (owner: maintainer) —
   same honest posture as the v1.1.0 sign-off; re-run against the deployed
   v1.1.1 stack after the UI changes land, before release close-out.
2. **LQ-07/LQ-13/LQ-17**: to be closed via controlled local/emulated tests in
   WP0 (case catalogue C.1); any live-observation limitation will be recorded
   rather than claimed as a pass.
3. Local gates run on Node v24.22.1; the deliberate `ci.yml` dispatch in WP6
   provides the Node 24 CI evidence for the release commit.

## Results — WP0 carried-exception closures (C.1)

Executed 2026-12-18 by agent-assisted local harness; evidence files under
`/private/var/folders/68/ts25dd2s4ml3c9y0kh6gnwbh0000gn/T/opencode/lq-closures/`.
No production system was touched; no outage was manufactured.

| Case | Kind | Result | Evidence |
|---|---|---|---|
| LQ-07 masked 5xx | local (controlled fault) | **PASS** | Production-mode local backend behind a throwaway TCP proxy; severing the proxy produced a genuine login-request 500 with body `{statusCode:500, error:"INTERNAL_SERVER_ERROR", message:"Internal server error", name:"PrismaClientKnownRequestError", path, timestamp, requestId}` — generic message + `requestId`, **no stack, no SQL, no connection string, no file paths**; the same `requestId` logged the underlying `P1017` Prisma detail server-side. `/health` stayed 200 with the DB down; `/health/ready` correctly reported `database: down` (503). Honest observations: the error body exposes the internal exception class name and an uppercase `error` field — recorded as a cosmetic disclosure note, not a release blocker. Also recorded: a fully unreachable DB prevents process boot (Prisma `onModuleInit` P1001) — masked-5xx proof therefore required the proxy-severing approach. |
| LQ-13 slow-request notice | emulated (deterministic 10 s delay, real Chromium on the local SPA build) | **PARTIAL → fix in flight** | In-app (`/trips`, inside AppShell): toast with the exact documented copy appeared **7,996 ms** after request start (≈ the 8,000 ms threshold), persisted while the request was slow, and cleared on settle (10,005 ms). **On auth pages (`/login`) the notice never appears**: `ToastContainer` is mounted only in AppShell, so slow login requests show nothing — a genuine gap found by this closure, not a harness artifact. Fix (mount the container on the auth layout) in progress; evidence: `lq13-timing.json`, `lq13-trips-toast-9s.png`, `lq13-login-9s.png`. Labelled emulated — never a natural Render cold start. |
| LQ-17 backend-stopped states | local (isolated `tally_lq17` DB, real UI session) | **PASS** | With the local backend stopped, all four views (dashboard, expenses, settle, ledger) rendered page-level error cards (`Something went wrong` / `We could not load …` / **Retry**) — no zero-formatted amounts, no empty-trip copy. After restart, Retry recovered every view to real content (dashboard needed 3 clicks for its three independent query cards; settle needed 2; expenses/ledger 1 each — recorded as UX observation, not a defect). One V111-08-adjacent observation: the Expenses header in the error state briefly read `0 activities in …` — a fake zero in the header, now being fixed (see FIX_PLAN). Screenshots up/down/recovered for all four views; structured result `lq17-result.json`. |

## Integrated pre-deploy gates — local evidence (2026-12-18, Node v24.22.1)

Full gate suite re-run on the completed `feat/v1.1.1` candidate (WP6 pre-deploy
local gates; the deliberate `ci.yml` dispatch provides the Node 24 CI evidence
for the pushed branch):

| Gate | Result |
|---|---|
| `pnpm lint` | pass — backend ESLint and frontend oxlint |
| Backend posting-engine | **8 suites / 108 tests passed** (incl. new `bootstrap-config.spec.ts`) |
| Backend integration | **7 suites / 97 tests passed** (incl. new `archive-race.integration-spec.ts`) |
| Backend e2e | **8 suites / 94 tests passed** (incl. new `denied-reads`, `token-hardening`, `input-bounds` specs) |
| Backend total | **23 suites / 299 tests passed** (baseline was 16/248 — 51 new regression tests) |
| Backend build | pass (`nest build`) |
| `prisma migrate status` | pass — **14 migrations, no new migration, schema up to date** (as the plan requires: no schema change in v1.1.1) |
| Frontend `test:coverage` | **56 files / 425 tests passed**; coverage **94.2% statements / 89.89% branches / 97.19% functions / 96.61% lines** |
| Frontend `build` + `check:bundle` | pass — **566 kB raw (WARN posture, fail >700 kB)** / **110.9 kB gzip ok** |
| Frontend Playwright e2e | **128 passed, 16 skipped** — zero unexplained diffs; 30 macOS baselines intentionally refreshed for the V111 changes (Linux baselines refreshed via the dispatched workflow — evidence below) |

## Deliberate CI dispatch — Node 24 evidence (2026-12-18)

`ci.yml` dispatched on the pushed branch and reviewed as an actual run
([run 50273837421](https://github.com/Hirushikanth/Tally/actions/runs/50273837421),
`workflow_dispatch`, verified pinned to branch tip `e1c9c69`; single job,
7m10s, Node 24.24.0, pnpm 10.33.2, ubuntu-latest):

| Lane | Result |
|---|---|
| Run conclusion | **SUCCESS** — no failed jobs or steps |
| `pnpm lint` / backend build / frontend build (Sentry, like production) | pass |
| `prisma migrate deploy` (CI database) | pass — 14 migrations, no new |
| Backend jest lanes | **23 suites / 299 tests** (108/97/94) — matches local exactly |
| Frontend vitest + coverage thresholds | **56 files / 425 tests**; 94.2/89.89/97.19/96.61 — matches local exactly |
| Fail-fast without `JWT_SECRET` | pass — server refuses to boot in production config |
| `check:bundle` (production build incl. Sentry) | pass with **WARN** — **638 kB raw / 134.7 kB gzip** (fail walls 700/160). Heavier than the local dev build (566/110.9) because CI builds with Sentry like production; release-safe, but the closest metric to the warn wall — noted for next-release bundle work |

Honest coverage note: this CI run is pinned to `e1c9c69`. The only commits after
it on the branch are binary-only (30 Linux visual PNGs, `872b06a`) and
docs-only (this record); no source changed after the CI-pinned commit, and
the confirming visual run below executed at `872b06a`.

## Linux visual baselines — dispatched workflow evidence (2026-12-18)

Paired-baseline completion for the 30 intentional visual changes:

| Step | Result |
|---|---|
| Generation run [50273890678](https://github.com/Hirushikanth/Tally/actions/runs/50273890678) (`update_snapshots=true`, SHA `e1c9c69`) | **SUCCESS** — 128 passed / 16 skipped, artifact `visual-snapshots-linux` (64 PNGs) |
| Artifact verification | **Exactly 30 differing PNGs — the Linux counterparts of the 30 refreshed darwin baselines; 34 byte-identical; zero unexpected diffs** (dark/light × 1440/820/390: archived-trip, balances, dashboard, event-details-modal, ledger, settle as applicable per viewport) |
| Baseline commit | `872b06a` `fix(frontend): refresh linux visual baselines for v1.1.1 changes` — SSH-signed, 30 PNGs only, pushed to `feat/v1.1.1` |
| Confirming run [50275909641](https://github.com/Hirushikanth/Tally/actions/runs/50275909641) (no update flag, SHA `872b06a`) | **SUCCESS — 128 passed / 16 skipped, zero visual diffs** |

## Results — V111 behavioral proofs (C.2)

All eight findings are implemented with focused regression tests; automated +
local-browser proof below. Live replay on the deployed stack is C.3 (WP6).

| Case | Kind | Result | Evidence |
|---|---|---|---|
| V111-01 | automated | **PASS** | Mixed 13-event/5-shared-expense fixture reads `13 activities in Kandy → Ella` (never "expenses") on Expenses subtitle, sidebar chip (`4 activities`), and trip-list card; singular/plural covered; `totalSpent` untouched |
| V111-02 | automated | **PASS** | Pending `Recording payment…` live region precedes POST resolution (deferred mutation); toast + persistent inline confirmation (`Payment recorded: Bob → Alice`, amount) appear once after the API accepts while refetches stay pending; failure clears pending with no success surface |
| V111-03 | automated | **PASS** | Duplicate and unknown add-member 409s keep byte-identical API bodies (D6 — backend contract test unchanged/passing) and now surface one uniform non-disclosing toast; non-409 errors keep normal mapping |
| V111-04 | automated | **PASS** | Role × status matrix on Expenses/Settle empty states and the two dashboard cards: viewers/archived get read-only copy with no impossible CTA; writers keep action copy; settled vs no-activity trips distinguishable via all-event count |
| V111-05 | automated | **PASS** | `denied-reads.e2e-spec.ts`: unknown/cross-team/non-member/departed → identical 404 "Trip not found" with no trip data across all 9 read routes; 401 unauthenticated, 200 for active members incl. VIEWER, 403 privileged writes, 409 archived writes all preserved |
| V111-06 | automated | **PASS** | One money contract: `Rs 103,000.00` / `USD 150.00` international grouping, always two fraction digits, negatives/zero preserved (U+2212 signed), across headers/cards/charts/ledgers/modals/toasts; minor-unit totals unchanged |
| V111-07 | automated/local | **PASS** | Adjustment-only field modifier: unused unit padding removed, spinner clearance kept, full-width on ≤560px; `-1000.00` fully visible (390px visual baselines refreshed in both themes) |
| V111-08 | automated/local | **PASS** | Expenses subtitle shows `Loading activities…` (pending) / `Activities unavailable` (error — never a digit count); dashboard keeps truthful `…`/`—`/skeleton states; real zero only after success; LQ-17 error views show no fake amounts |

## Results — live re-verification (C.3)

**Deploy context (2026-12-18):** PR #52 `Dev → main` merged (`b29b1be`);
deploy run [50277040084](https://github.com/Hirushikanth/Tally/actions/runs/50277040084)
green (secrets gate 7/7, `prisma migrate deploy` — *no pending migrations*,
Render API live, Vercel CLI **69.4.0** confirmed in logs, smoke journey
passed); CI-on-main run
[50277039954](https://github.com/Hirushikanth/Tally/actions/runs/50277039954)
green at the same SHA. Production: API `https://tally-api-f95d.onrender.com`
(`200`), SPA `https://tally-spa.vercel.app` (`200`).

All evidence below is **LIVE** (deployed production stack; real Chromium
1.66.0 headless for browser rows). Non-destructive: fresh `v111c3*` test
accounts/trips only, all test trips left **archived**, nothing deleted.

### Security half (API + headers) — 28/28 PASS

| Check | Observed (LIVE) |
|---|---|
| Health | `200` with expected body |
| SPA security headers | Strict CSP (same-origin + Sentry ingest only), `nosniff`, `Referrer-Policy: no-referrer`, HSTS preload |
| API Helmet headers | Full helmet set on `/health` (nosniff, COOP/CORP, frame protections, no reflection) |
| CORS allowed origin | Allowlist value echoed for `tally-spa.vercel.app`; preflight `204` with correct methods/headers |
| CORS disallowed origin | **No `access-control-allow-origin` at all** (fail-closed, no reflection), preflight included |
| Unauthenticated | `401` uniform shape on `/trips` and trip-scoped routes |
| Refresh rotation / logout replay | Rotation issues a new token; old token `401`; after logout the replayed token `401` (revoked) |
| Security-question recovery | Wrong answers `401`; complete correct answer set → reset token; reset revokes all active refresh sessions; reset token is single-use (replay `401`) |
| Denied reads (V111-05) | All 9 trip-scoped read routes: non-member and unknown-trip → byte-identical `404 "Trip not found"` (no data); unauthenticated → `401` |
| Role/status writes | VIEWER write `403`; archived-write `409 "Trip is archived and read-only"` |
| Masked 400 | Uniform validation shape only — no stack/SQL/Prisma internals |

Informational, matching documented residuals: pre-logout access tokens stay
valid until natural expiry (SEC-08 accepted trade-off); Vercel's static-host
`access-control-allow-origin: *` on the SPA root is a platform header — the
API's own CORS is fail-closed.

### Behavioral half (real browser, V111-01..08) — 8/8 PASS

| Case | Observed (LIVE) |
|---|---|
| V111-01 | Subtitle `13 activities in <trip>` (never "expenses"); sidebar chip `13 activities`; trip card `2 travelers · 13 activities` |
| V111-02 | `Recording payment…` live region during pending; exactly **one** success toast; inline confirmation `Payment recorded: <Member> → <Owner> Rs 53,900.00` persists after toast dismissal |
| V111-03 | Unknown and duplicate add-member 409s → one uniform non-disclosing toast; API bodies identical after normalizing per-request `timestamp`/`requestId` |
| V111-04 | VIEWER and archived states show read-only copy with no impossible CTA (dashboard, Expenses, Settle); archived banner present; settled DOM re-verified |
| V111-05 | Non-member deep-link: API `404 "Trip not found"`; SPA generic error card with Retry; trip data never appears in DOM (no flash) |
| V111-06 | LKR `Rs 103,000.00`-style grouping and `USD 150.00`, always two fraction digits, correct currency per trip across dashboard/Expenses/ledger (53/53 + 8/8 values valid) |
| V111-07 | 390×844 light+dark: adjustment input full wrapper width (83% of dialog), `-1000.00` and `-1234567.89` fully visible, no horizontal overflow |
| V111-08 | Pending: `Loading activities…` subtitle, skeletons, `…` figures — no digit counts or fake zeros; success: `14 activities in <trip>`, real amounts |

New observations recorded in [FIX_PLAN.md](FIX_PLAN.md) (OBS-05..07, none
blocking): stale sidebar activity count until trips refetch after a settle
payment; a transient non-archived empty-state copy on first load of the
archived viewer Expenses view (settled DOM correct); the Vercel static-host
`ACAO: *` informational.

### Additive data footprint (append-only, documented per plan)

- **Security lane:** 2 accounts (`v111c3-1797590618854-{a,b}@example.com`), 1
  LKR trip (owner + VIEWER member, 1 shared expense) — left ARCHIVED.
- **Browser lane:** 3 accounts (`v111c3b-20261218-1049-{owner,member,outsider}@example.com`),
  3 trips (LKR with 14 events incl. a recorded settlement, USD with 1 event,
  empty LKR) — **all left ARCHIVED**.
- No pre-existing data was read-modified or deleted; no journal rows removed.

## Results — maintainer human checks (C.4) — real iPhone (2026-12-19)

**Kind:** live (deployed production stack, `https://tally-spa.vercel.app`) on
the maintainer's real iPhone through iPhone Mirroring on macOS 27.2.1.
**Status:** real-device mobile pass executed; **not a clean pass** — three
real-device findings opened (C4-03 High, C4-01, C4-02), SR-01–05 not executed,
N-07 acceptance decision left open, provider console checks partially passing.
The C.4 boxes in the release checklist stay open.

### Environment and method

- **Device:** iPhone 17 (model MG464LL/A), **iOS 27.3**, system Safari on
  iOS 27.3 (Safari build number is not shown in Settings → About). Captured
  from Settings → General → About: `c4-evidence/device-iphone17-ios27.3.png`.
- **Viewing path:** real iPhone screen mirrored by iPhone Mirroring on
  macOS 27.2.1 (host display 1470×956 pt, captures 2×). Portrait mirror window
  325×717 pt (captures 650×1434 px); wide/landscape checks used the mirrored
  phone window sized to **844×390 pt** (capture 1688×780 px) and **928×717 pt**
  (capture 1856×1434 px). Those wide checks are real-device rendering at the
  named viewport sizes through window sizing, **not** physical device rotation.
- **Evidence folder (base):**
  `/private/var/folders/68/ts25dd2s4ml3c9y0kh6gnwbh0000gn/T/opencode/c4-evidence/`
  — all files named in this section live there.
- **Dedicated data only:** `tally.c4.20261219-1235.{owner,member,viewer,outsider}@example.com`
  (see footprint at the end).
- **Method limits (recorded honestly):** the iPhone Mirroring session had the
  Mac hardware keyboard attached, so the **iOS on-screen keyboard never
  appeared** — keyboard-overlay behaviour could not be directly observed.
  iPhone Mirroring does not carry iOS VoiceOver speech; a macOS VoiceOver +
  Safari pass was started but stopped before any app reading was recorded, so
  **SR-01–SR-05 have no evidence and are not claimed**. No systematic
  44-pt measurement of every control was taken.

### Case results

| Case | Result | Observed on the real iPhone |
|---|---|---|
| SR-01–SR-05 | **NOT EXECUTED** (owner: maintainer) | Maintainer decision 2026-12-19: wrap up C.4 at the real-device mobile checks only; no real screen-reader pass was recorded. Remains open. |
| VC-07 | **PARTIAL — not fully verified** | Portrait (325×717 pt window): header clears the Dynamic Island/status bar, bottom nav (Trips / Overview / Expenses / Settle / More) sits above the home indicator, no control overlap. All five tabs were reachable; no accidental tab activation observed. One tap sequence did not register on the bottom nav while the page was scrolled and worked after resetting to top/reload — treated as a mirror-input/scroll-position artefact, not counted as an app defect. No exhaustive ≥44-pt measurement was performed (design token `--touch-target: 44px`, `frontend/src/index.css:109`, is code-only evidence). |
| VC-09 | **FAIL — C4-01, C4-02** | Glass blur / sheet scrims, bottom sheets and modal height rendered on real iOS Safari (`more-sheet.png`, `event-tap.png`, `expense-detail.png`, `expense-detail-scroll.png`). **C4-01:** focusing a form input triggers iOS Safari auto-zoom (14 px inputs) and the zoom persists after keyboard dismiss/modal close (`emailfocus.png`, `signedout.png`, `modal-keyboard.png`, `modal-after-done.png`, `after-close-zoom.png`). **C4-02:** BalanceChart amounts ellipsize in portrait (`overview-loaded.png`, `chart-crop.png`). Software-keyboard overlay not observable (method limit above). |
| VC-08 / N-07 | **PARTIAL — N-07 confirmed; acceptance decision open** | At **844×390 pt** the desktop sidebar rail appears (breakpoint is `max-width: 820px`), ~150 pt wide with truncated trip chips (`C4 Verifi…  3 activities`) and compressed main content — N-07 reproduced on the real device window (`landscape-844x390-balances-light.png`); the 928×717 pt window shows the expected desktop rail (`wide-928x717-balances-light.png`). At 766×391 pt the bottom nav returns (`landscape-expenses-loaded.png`). Add-expense modal in landscape scrolls internally to its footer and Cancel closes it (`landscape-add-expense-modal*.png`). Archived read-only banner and absence of write controls verified across Overview / Expenses / Settle / More (`portrait-archived-*.png`). Outsider deep-link shows only the generic error card, no trip data (`portrait-outsider-deeplink-404.png`; API `404 "Trip not found"`). Landscape nav/toast safe-area placement was not directly observed (no toast surfaced in that pass). |

### VC-09 findings detail

- **C4-01 — iOS Safari input auto-zoom.** `.form-input` / `.form-select` /
  `.form-textarea` use `font-size: var(--text-ui)` = **14 px**
  (`frontend/src/index.css:476–487`, `--text-ui: 14px` at `index.css:100`),
  below iOS Safari's 16 px focus-zoom threshold. Reproduced on the login
  screen and the Add expense modal; after dismissing the accessory keyboard
  bar and closing the modal the zoom persisted and clipped the page
  horizontally until reload. Logged in `FIX_PLAN.md` as C4-01.
- **C4-02 — BalanceChart amount ellipsis.** At the ≤560 px breakpoint the
  chart sets `--zc-amount-w: 78px` (`BalanceChart.css:205–210`) and
  `.zc-amount` is 12 px with `overflow: hidden; text-overflow: ellipsis;
  white-space: nowrap` (`BalanceChart.css:114–125, 221–223`), so real iPhone
  portrait shows `+ Rs 300.…` / `− Rs 300.…` (`overview-loaded.png`,
  `chart-crop.png`). The rest of the dashboard rendered correctly: `Spent
  together Rs 1,000.00`, `You are owed Rs 300.00`, Food `Rs 1,000.00`, Latest
  list, loan/expense detail modals (`event-tap.png`, `expense-detail.png`).
  Logged in `FIX_PLAN.md` as C4-02.

### Other real-device flows exercised

- Expenses list + detail modal open/close (`expenses-loaded.png`,
  `expense-detail.png`, `expense-detail-scroll.png`); Settle up suggestion and
  recorded payment (`settle-loaded.png`, `payment-modal.png`, `payment-after.png`);
  after recording, Overview showed `spent`, square state and Balances all
  square (`overview-settled.png`, `balances-light.png`); More sheet
  (`more-sheet.png`); theme switch to Paper & Copper light (`light-theme.png`);
  Home Screen round trip and back to Safari (`cmd1-se.png`, `back-safari.png`).
- Outsider account verified read-only: own trip list empty, deep-link
  `/trips/cmxu2c8j2000hi21jus2c0zhf` → generic "Something went wrong / We could
  not load this trip. / Retry" card and API `404 "Trip not found"`.
- **C4-03 (new finding, discovered during the outsider sign-in flow) — stale
  previous-account data shown after account switch.** After signing out the
  owner and signing in as the outsider in the same tab, the Trips page
  rendered the **owner's cached archived trip** (`C4 Verification 20261219`,
  `C4 mobile verification`, `3 travelers · 3 activities`) — see
  `outsider-signed-in-stale-owner-trips.png` (also shows the residual login
  zoom from C4-01). A manual reload showed the correct empty state
  (`outsider-reloaded-empty.png`). The API is correct for the outsider (`GET
  /trips` → `[]`, `GET /trips/:id` → `404 "Trip not found"`); the cause is
  client-side React Query cache not cleared on logout/auth change
  (`frontend/src/components/layout/Sidebar.tsx:61–74`,
  `frontend/src/store/auth.store.ts:48–55`, 2-minute `staleTime` in
  `frontend/src/main.tsx:24–31`). Logged as **C4-03 (High, privacy)** in
  `FIX_PLAN.md`.
- Archived trip (`cmxu2c8j2000hi21jus2c0zhf`, `POST /trips/:id/archive` → 200,
  `status: ARCHIVED`): Overview / Expenses / Settle / More show the "This trip
  is archived and read-only" banner with no Add expense / Record payment
  controls; Expenses reads `3 activities in C4 Verification 20261219` including
  the recorded settlement; Settle shows the read-only "Everyone is square"
  card (`portrait-archived-overview2.png`, `portrait-archived-expenses2.png`,
  `portrait-archived-settle2.png`, `portrait-archived-more.png`).

### Additive data footprint (append-only, 2026-12-19)

- 4 accounts: `tally.c4.20261219-1235.{owner,member,viewer,outsider}@example.com`.
- Trip **C4 Verification 20261219** (`cmxu2c8j2000hi21jus2c0zhf`, LKR): 3
  travelers (owner/member/viewer); 1 shared expense Rs 1,000.00 (Food, equal
  owner+member); 1 loan Rs 200.00 (Transport, member→owner); 1 recorded
  settlement Rs 300.00 (member→owner); **ARCHIVED**.
- Trip **C4 VoiceOver 20261219** (`cmxu461kg001hi21jexno1601`, LKR): created
  for the screen-reader pass that was **not** completed; 3 travelers; same two
  seed events (no payment/settlement); **ARCHIVED**.
- No journal rows deleted; no real user data touched; both test trips left
  archived.

## Results — C.4 fix pass (local, 2026-12-19)

**Kind:** local (source changes + unit/CSS-contract tests + local Playwright
pixel baselines). Committed and pushed to `feat/v1.1.1` (`d21393c` code/tests/
darwin baselines, `e7d8138` docs, `2e6aa6a` Linux baselines) on 2026-12-19;
not deployed or re-tested on the real iPhone — the real-device C.4 result
above stands until a re-test runs against the deployed build.

| Finding | Local change | Regression evidence |
|---|---|---|
| C4-03 (High) | Singleton `queryClient` moved to `frontend/src/lib/queryClient.ts`; `useAuthStore.login()` and `logout()` call `queryClient.clear()` (`frontend/src/store/auth.store.ts`), so both explicit sign-out and forced 401 sign-out drop the departing account's cached queries; `setAuth()` (token refresh) leaves the cache intact. | `frontend/src/store/auth.store.test.ts`: logout clears cached `['trips']`/trip-detail data, login clears stale cache, `setAuth` retains cache (3 new tests) |
| C4-01 (Medium) | iOS-only `@supports (-webkit-touch-callout: none)` rule in `frontend/src/index.css` sets `.form-input`, `.form-select`, `.form-textarea`, `textarea.form-input` to `16px` (above iOS Safari's focus-zoom threshold); desktop/mobile web CSS untouched. | `frontend/src/lib/mobileCssFixes.test.ts` contract test; lint/build green |
| C4-02 (Low–Medium) | `frontend/src/components/ledger/BalanceChart.css` ≤560 px breakpoint now uses `--zc-amount-w: clamp(104px, 32vw, 124px)` (name column stays 92 px), so signed LKR amounts fit at 390 px. | `frontend/src/lib/mobileCssFixes.test.ts` contract test; 390 px light/dark dashboard/balances/archived-trip Playwright renders show full amounts (`+ Rs 3,920.00`, `− Rs 3,680.00`, …); **6 darwin + 6 Linux 390 px baselines refreshed** (Linux: visual run 50468955928 at `e7d8138`, baseline commit `2e6aa6a`, confirming run 50469393487 green with zero diffs) |

Local gates (Node **v24.22.1**, frontend workspace):

- `pnpm --filter frontend lint` — pass.
- `pnpm --filter frontend test` — **57 files / 430 tests passed** (five new
  tests: three cache-clear store tests + two CSS contract tests).
- `pnpm --filter frontend test:coverage` — pass (94.22% statements / 89.89%
  branches / 97.19% functions / 96.61% lines). One earlier coverage run hit a
  single transient timeout in a `ForgotPasswordPage` axe test; the rerun was
  clean (not related to these changes).
- `pnpm --filter frontend build` — pass.
- `pnpm --filter frontend e2e` before baseline refresh — 122 passed,
  16 skipped, exactly 6 expected mismatches (darwin 390 px × light/dark ×
  dashboard/balances/archived-trip); after `e2e:update` — **128 passed,
  16 skipped**, only the 6 darwin PNGs changed.

- Linux baselines: visual run
  [50468955928](https://github.com/Hirushikanth/Tally/actions/runs/50468955928)
  (`update_snapshots=true`, SHA `e7d8138`) — SUCCESS; artifact
  `visual-snapshots-linux` (64 PNGs) differed from committed Linux baselines
  in **exactly the 6 expected 390 px PNGs** (light/dark × dashboard, balances,
  archived-trip), the other 58 byte-identical; signed commit `2e6aa6a`
  `fix(frontend): refresh linux visual baselines for C.4 fixes` pushed;
  confirming run
  [50469393487](https://github.com/Hirushikanth/Tally/actions/runs/50469393487)
  (no update flag, SHA `2e6aa6a`) — **SUCCESS, zero visual diffs**.

**Still required before C.4 can close:** ~~deploy the fix commit, re-run
C4-01/C4-02/C4-03 on the real iPhone against the deployed build, and resolve
C4-OBS-01/C4-OBS-02 (N-07 acceptance, SR-01–05)~~ — resolved by maintainer
dispositions on 2026-12-19: fixes deployed (PR #55/#56, deploy run
[50472578519](https://github.com/Hirushikanth/Tally/actions/runs/50472578519)
green at `992c7ac`, CI-on-main
[50472578488](https://github.com/Hirushikanth/Tally/actions/runs/50472578488)
green, health 200/200); C4-01/02/03 **accepted without a device re-test**
(maintainer-accepted evidence on regression tests + CI + deployed smoke —
not a claimed device pass); N-07 acceptance **deferred to the next release**;
SR-01–05 **explicit deferral**; SEC-16/SEC-09 provider protections
**deferred with owner**. See RELEASE_CHECKLIST v1.1.1 sign-off.

## Findings summary

Status at 2026-12-19 (mirrored from [FIX_PLAN.md](FIX_PLAN.md)):

- **C4 findings:** C4-03 (High — privacy: previous account's cached data shown
  after sign-out → sign-in), C4-01 (Medium — iOS Safari auto-zoom with 14 px
  form inputs), C4-02 (Low–Medium — BalanceChart amount ellipsis on real
  iPhone portrait). **Fixed 2026-12-19 with regression tests, deployed to
  production (`992c7ac`, deploy run 50472578519, CI-on-main 50472578488),
  and accepted by maintainer disposition without a device re-test** —
  maintainer-accepted evidence, not a claimed device pass.
- **Open observations/decisions:** C4-OBS-01 (N-07 confirmed at 844×390;
  desktop-rail acceptance **deferred to the next release**, owner:
  maintainer), C4-OBS-02 (SR-01–05 not executed — **explicit deferral**;
  on-screen keyboard overlay and 44-pt measurement gaps).
- **Release close-out:** C.4 completed 2026-12-19 with maintainer
  dispositions: C4-01/02/03 accepted (see above), VC-07/09 executed on the
  real device, VC-08 verified with N-07 deferred, SR-01–05 explicit
  deferral, provider protections (SEC-09/13/16) deferred with owner — see
  RELEASE_CHECKLIST v1.1.1 sign-off. Deferred items are recorded as
  deferrals, never as passes.
