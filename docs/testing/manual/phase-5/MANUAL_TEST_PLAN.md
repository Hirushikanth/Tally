# Manual Test Plan — Tally Phase 5 (Launch Readiness)

**Build under test:** deployed **v1.1.0** stack (SPA on Vercel, API on Render,
PostgreSQL on Neon) unless a case is marked **local**.
**Plan source:** Appendix A of the
[Phase 5 Launch Readiness Plan](../../../planning/PHASE5_LAUNCH_READINESS_PLAN.md),
plus the L-5 maintainer checks folded in from Phase 4.
**Audience:** the maintainer (screen-reader, real phone, notched landscape,
real iOS Safari) and the agent (live API/security checks, browser journey,
axe/responsive checks).
**Execution window:** WP3 Stage C (post-deploy live verification) and WP4
(operations drills), with local-only items called out explicitly.

> **Important:** this plan is for verification against the **deployed v1.1.0
> release**, not the local v1.0.0 stack. The WP0 baseline in
> [README.md](README.md) is local evidence only and does not tick any live
> case.

---

## A. What you need

| Tool | Version / requirement | Check |
|---|---|---|
| git | 2.40+ | `git --version` |
| Node.js | **24** (`.nvmrc`) | `nvm use && node -v` |
| pnpm | 10 | `pnpm -v` |
| curl + jq | current | `curl --version && jq --version` |
| Browser | fresh profile, current Chrome/Firefox/Safari | Live SPA origin |
| Screen reader | VoiceOver (macOS/iOS) or NVDA + Firefox | Maintainer cases |
| Device | Real phone, notched landscape device, iOS Safari | Maintainer cases |
| Local stack | Local backend + frontend + local PostgreSQL for LQ-17 error-state run | `pnpm dev` |

Live origins (from the plan baseline):

- SPA: `https://tally-spa.vercel.app`
- API: `https://tally-api-f95d.onrender.com`
- Local nginx smoke target: `http://localhost:8080` (only for the nginx
  equivalent in LQ-03 and local error-state evidence).

> **Node 24 is required for any local tooling.** Node 25 overrides jsdom's
> `localStorage` and fails frontend tests with `storage.setItem is not a
> function`; this is an environment issue, not an app regression.

---

## B. Preparation before live cases

Run these from the deployed release commit; do not touch production data
except through the documented release flow.

1. Confirm the deploy pipeline is green on `main` for the v1.1.0 release commit
   (`deploy.yml`: owner migrations → Render → Vercel → live smoke).
2. Use a **fresh browser profile** for the browser journey unless a case says
   otherwise (theme and session state should start clean).
3. Record **browser, OS, viewport, date** with every result in
   [MANUAL_TEST_REPORT.md](MANUAL_TEST_REPORT.md).
4. Space auth/recovery checks to respect the production rate limit (5/min
   auth, 100/min global); do not intentionally lock yourself out.
5. For the demo-access case (LQ-10), use the public demo credentials documented
   in README/DEMO.md after the WP3 demo seed has been run.
6. For LQ-17 (local error states), use the local dev stack only — never stop
   production to observe errors.

---

## C. Test cases

Legend:

- **LIVE** — run against the deployed v1.1.0 stack.
- **LIVE + LOCAL** — live check plus the equivalent local nginx/stack check.
- **LOCAL** — intentionally run on the local stack; record as local evidence.
- **MAINTAINER** — human screen-reader / real-device run on the deployed app.

### C.1 Live API & security spot checks (A.1)

| ID | Scope | Case | Expected |
|---|---|---|---|
| LQ-01 | LIVE | `GET /health`, `GET /health/ready` on the live API | Both return 200; readiness reports DB reachable |
| LQ-02 | LIVE | `curl -sI` against the live API/SPA: Helmet/security headers | Security headers present (`X-Content-Type-Options`, `X-Frame-Options`/frame-ancestors, `Referrer-Policy`, HSTS where applicable); no `X-Powered-By` |
| LQ-03 | LIVE + LOCAL | CSP smoke: live Vercel `/`, `/theme-init.js`, hashed `/assets/*.js`; same on local nginx `localhost:8080` | Strict identical `Content-Security-Policy` on every response; no inline scripts; external theme bootstrap present; Vercel and nginx policies match `csp.test.ts` expectations |
| LQ-04 | LIVE | Duplicate-email register; unknown trip; invalid request body | 409 duplicate email; 404 unknown trip/missing resource; 400 validation, per documented error mapping; no internal details |
| LQ-05 | LIVE | Recovery flow: unknown email; wrong answers; complete stored answers → reset | Inline errors, no redirect to `/login`; unknown/partial/extra answers rejected with 401; complete answer set issues single-use atomic reset; D6 enumeration posture accepted |
| LQ-06 | LIVE | Production throttling | Auth endpoint 5/min observable; global 100/min; refresh/logout 20/min; space checks to avoid self-lockout; documented in-memory per-instance limitation noted |
| LQ-07 | LIVE | Masked 5xx response shape (trigger a genuinely failing case; do not fabricate one) | 5xx body is masked, includes `requestId`, no stack trace/internal details |

### C.2 Live browser journey (A.2)

| ID | Scope | Case | Expected |
|---|---|---|---|
| LQ-08 | LIVE | Register → logout → login (case-insensitive email) → reload | Session persists on reload; login accepts email case-insensitively; logout clears session; refresh rotation is silent |
| LQ-09 | LIVE | Create trip → add member → add all six event types (shared expense, loan, repayment, settlement, refund, adjustment) → balances/ledger | Every entry reflected; balances/ledger reconcile (debit = credit); settle-up suggestion appears; trip summary/recent events load from summary endpoint |
| LQ-10 | LIVE | Login with published demo credentials; view archived demo trip | Archived read-only banner shown; zero write controls; direct API write returns 409 `Trip is archived and read-only`; reads still work; balanced seeded content renders |
| LQ-11 | LIVE | Leave at non-zero balance; settle; leave at zero | Leave blocked with guidance at non-zero balance (server + trigger); leave succeeds at zero balance |
| LQ-12 | LIVE | Silent refresh past access-token expiry; logout | New token pair issued silently; logout revokes refresh token; replay returns 401 (replay grace behavior observed for concurrent refresh) |
| LQ-13 | LIVE | Cold start after idle on free tier (Render spins down) | Slow-request notice appears around ~8 s with non-technical copy (WP1); request completes/recover; notice clears; no accounting vocabulary |
| LQ-14 | LIVE | Responsive + keyboard walkthrough on live origin (390/820/1440; both themes) | Layout clean at all three widths; modals trap focus, Escape closes, focus restores; bottom sheet on mobile; touch targets ≥44 px emulated; no horizontal overflow |
| LQ-15 | LIVE | axe scan on live login, trips, dashboard | 0 critical/serious violations |
| LQ-16 | LIVE | Reduced-motion on live origin | No entrance/exit animation; content visible and usable |
| LQ-17 | LOCAL | Error states + Retry with backend stopped (local stack only) | Every page shows error card with working Retry (never "No X yet"); restore backend → Retry recovers; recorded as local evidence |

### C.3 Maintainer human checks (A.3, folded in per L-5)

| ID | Scope | Case | Expected |
|---|---|---|---|
| SR-01 | MAINTAINER | Real screen reader on live dashboard figures and balance chart | Each member read as owed/owes/square; decorative bars/amounts not duplicated; chart has accessible summary |
| SR-02 | MAINTAINER | Real screen reader: open each dialog on live origin | Role and accessible name announced; background not reachable / announced inert |
| SR-03 | MAINTAINER | Real screen reader: expenses list rows on live origin | Each row announces "View details for …"; type/category/date readable |
| SR-04 | MAINTAINER | Real screen reader: archived trip banner on live origin | Read-only banner announced; write controls absent |
| SR-05 | MAINTAINER | Real screen reader: settle-up cards on live origin | "X pays Y" region name; amount and action clear and uniquely named |
| VC-07 | MAINTAINER | Real phone (ideally iOS Safari): touch targets, safe areas, keyboard overlay in modals | All controls ≥44 px; no accidental taps in bottom nav; safe-area insets respected |
| VC-08 | MAINTAINER | Real notched device, landscape | Modals scroll internally; nav/toast respect insets; confirm or fix N-07 (844×390 desktop rail) on the real device |
| VC-09 | MAINTAINER | Real iOS Safari: glass blur, `100dvh`, keyboard overlay in modals, safe-area insets | Renders and behaves correctly on real iOS Safari |

### C.4 Phase 4 carry-over confirmation (N-07)

| ID | Scope | Case | Expected |
|---|---|---|---|
| N-07 | MAINTAINER | 844×390 landscape on a real notched device | Confirm whether desktop rail is acceptable on device; record outcome in report/FIX_PLAN |

---

## D. Recording results

Fill in [MANUAL_TEST_REPORT.md](MANUAL_TEST_REPORT.md) with date, browser/OS,
viewport, and evidence (command output or screenshot path) for each case. A
**FAIL** needs the exact repro steps, expected vs actual, and a screenshot or
console/axe output. Log blockers in [FIX_PLAN.md](FIX_PLAN.md); do not
overwrite historical results — append a re-test section with the date and
build after any fix and re-deploy through the pipeline.
