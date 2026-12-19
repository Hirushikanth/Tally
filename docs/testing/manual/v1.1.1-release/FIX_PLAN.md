# v1.1.1 Manual Verification — Fix Plan

> **Repo path:** `docs/testing/manual/v1.1.1-release/FIX_PLAN.md`
> **Status:** opened 2026-12-18 (WP0). Every confirmed issue gets a numbered
> finding below with severity, owner, remediation, regression test, and re-test
> criteria. **No open Critical/High finding may be released.**

## Findings

### Carried v1.1.0 exceptions (open at WP0)

| # | Finding | Severity | Owner | Status |
|---|---|---|---|---|
| LQ-07 | Masked-5xx behavior never observed against a genuine 5xx | Medium (evidence gap) | WP0 | **CLOSED 2026-12-18** — controlled local proof (see MANUAL_TEST_REPORT C.1); live observation remains an honest open limitation, never claimed |
| LQ-13 | Slow-request notice never triggered naturally | Low (evidence gap) | WP0 | **PARTIAL → fix in flight** — emulated proof at ~8.0 s inside AppShell; discovered the notice never renders on auth pages (ToastContainer only in AppShell); fix mounted in the auth layout, re-verification to follow |
| LQ-17 | Backend-stopped page error states untested this cycle | Low (evidence gap) | WP0 | **CLOSED 2026-12-18** — all four views show error cards + Retry, recover after restart; observations recorded (multi-card retry on dashboard) |

### New observations from the closures (2026-12-18)

| # | Finding | Severity | Disposition |
|---|---|---|---|
| OBS-01 | 5xx error body exposes the internal exception class name (`name: "PrismaClientKnownRequestError"`) and an uppercase `error` enum; no stack/SQL/paths leak | Low (cosmetic disclosure) | Recorded; not fixed in v1.1.1 — noted for triage next release |
| OBS-02 | Slow-request notice absent on auth pages (LQ-13 gap) | Low | **Fix in flight** (auth-layout toast mount) with regression test |
| OBS-03 | Expenses header renders `0 activities` in the events-error state (fake zero per V111-08) | Low | **Fix in flight** (truthful error-state subtitle) with regression test |
| OBS-04 | Dashboard recovery after backend stop requires one Retry per failed query card (3 clicks) | Low (UX) | Recorded, not fixed — outside v1.1.1 scope |
| OBS-05 | Sidebar trip chip shows a stale activity count after recording a settlement until a trips refetch/navigation (C.3 live observation) | Low (UX) | Recorded, not fixed — next release |
| OBS-06 | On first load of the archived VIEWER Expenses view, the empty card briefly renders the non-archived viewer copy before the trip query resolves; settled DOM is correct (C.3 live observation) | Low (transient) | Recorded, not fixed — next release |
| OBS-07 | Vercel serves the SPA static root with platform `access-control-allow-origin: *`; the API's own CORS is fail-closed and verified so (C.3 informational) | Informational | Recorded; platform header, no action |

### v1.1.1 live-simulation findings (V111-01–08)

| # | Finding | Severity | Affected surface | Status |
|---|---|---|---|---|
| V111-01 | "Expenses" counts include non-expense events | Low | Expenses subtitle, sidebar chip, trip-list card | Open — WP3 |
| V111-02 | Settlement success toast delayed and easy to miss | Low | Settle up feedback | Open — WP3 |
| V111-03 | Generic add-member 409 copy is a dead end | Low | Add member UX | Open — WP4 |
| V111-04 | Impossible-action copy in empty states (VIEWER/archived) | Low | Expenses/Settle up empty states | Open — WP4 |
| V111-05 | Cross-team denied reads mix 404 and 403 | Low | Trip read endpoints | Open — WP2 |
| V111-06 | LKR grouping/decimals differ from USD | Cosmetic | Money formatting | Open — WP5 |
| V111-07 | Negative adjust-balance input clipped at narrow width | Cosmetic | Adjust balances modal | Open — WP5 |
| V111-08 | Transient placeholders can read as zeroes while loading | Cosmetic | Dashboard, Expenses header | Open — WP4 |

### Real-device findings from C.4 (2026-12-19, iPhone 17 / iOS 27.3)

| # | Finding | Severity | Owner | Status |
|---|---|---|---|---|
| C4-03 | **Previous account's cached data is shown after an account switch.** Signed out the owner and signed in as the outsider in the same tab: the Trips page rendered the owner's archived trip (`C4 Verification 20261219`, description, `3 travelers · 3 activities`) instead of the outsider's empty list; a reload showed `No trips yet`. API behavior is correct (outsider `GET /trips` → `[]`, `GET /trips/:id` → `404 "Trip not found"`). Cause: React Query cache is never cleared — `Sidebar.handleLogout` calls `authStore.logout()` then navigates (`frontend/src/components/layout/Sidebar.tsx:61–74`), `logout()` only resets auth state (`frontend/src/store/auth.store.ts:48–55`), and the shared `QueryClient` has a 2-minute `staleTime` (`frontend/src/main.tsx:24–31`), so cached `['trips']` (and any cached trip detail queries) from the previous user are served to the next user. Evidence: `c4-evidence/outsider-signed-in-stale-owner-trips.png`, `outsider-reloaded-empty.png` (real iPhone 17 / iOS 27.3, 2026-12-19). | **High (privacy — cross-account data exposure on a shared tab/device)** | Next patch (maintainer) | **FIXED locally (2026-12-19) — deployed real-device re-test still required; release-blocking until then.** Fix: singleton `queryClient` moved to `frontend/src/lib/queryClient.ts`, cleared in `login()` and `logout()` (`frontend/src/store/auth.store.ts`), covering explicit sign-out and forced 401 sign-out; `setAuth` (token refresh) keeps the cache. Regression tests: `frontend/src/store/auth.store.test.ts` (logout clears cache, login clears cache, setAuth retains cache). Local gates: frontend lint, build, 57 files / 430 tests green. Re-test on the real device after deploy: owner sign-out → outsider sign-in shows the empty list with no owner data before any reload; also sign-out → back/forward navigation. |
| C4-01 | **iOS Safari auto-zooms the page on form-input focus.** `.form-input` / `.form-select` / `.form-textarea` use `font-size: var(--text-ui)` = 14 px (`frontend/src/index.css:476–487`, token at `index.css:100`), below iOS Safari's 16 px focus-zoom threshold. Reproduced on the login screen and the Add expense modal on the real iPhone; the zoom persists after dismissing the keyboard accessory bar and after closing the modal, clipping the page horizontally until reload (`c4-evidence/emailfocus.png`, `signedout.png`, `modal-keyboard.png`, `modal-after-done.png`, `after-close-zoom.png`). | Medium (usability; every form on real iOS Safari) | Next patch (maintainer) | **FIXED locally (2026-12-19) — deployed real-device re-test still required.** Fix: iOS-only `@supports (-webkit-touch-callout: none)` rule in `frontend/src/index.css` sets `.form-input` / `.form-select` / `.form-textarea` / `textarea.form-input` to 16 px. Contract test: `frontend/src/lib/mobileCssFixes.test.ts`. Re-test on the real iPhone after deploy: focusing inputs on login and in the Add expense modal does not zoom the layout; modal and page stay unclipped after blur/close. |
| C4-02 | **BalanceChart amounts are ellipsized on the real iPhone portrait.** At the ≤560 px breakpoint the chart uses `--zc-amount-w: 78px` (`frontend/src/components/ledger/BalanceChart.css:205–210`) and `.zc-amount` is 12 px with `overflow: hidden; text-overflow: ellipsis; white-space: nowrap` (`BalanceChart.css:114–125, 221–223`); the real iPhone shows `+ Rs 300.…` / `− Rs 300.…` instead of the full formatted amounts (`c4-evidence/overview-loaded.png`, `chart-crop.png`). | Low–Medium (money display; V111-06 on real device) | Next patch (maintainer) | **FIXED locally (2026-12-19) — deployed real-device re-test still required.** Fix: at ≤560 px `--zc-amount-w: clamp(104px, 32vw, 124px)` (name column stays 92 px) in `frontend/src/components/ledger/BalanceChart.css`; 390 px Playwright rendering shows `+ Rs 3,920.00` etc. fully unclipped. Contract test: `frontend/src/lib/mobileCssFixes.test.ts`. 6 darwin 390 px baselines refreshed (light/dark × dashboard, balances, archived-trip); 6 Linux counterparts generated by visual run 50468955928 at `e7d8138` and committed as baseline commit `2e6aa6a`; confirming visual run 50469393487 at `2e6aa6a` green (128 passed / 16 skipped, zero visual diffs). Re-test on the real iPhone after deploy: `+ Rs 300.00` / `− Rs 300.00` and larger grouped amounts render unclipped in portrait. |
| C4-OBS-01 | **N-07 confirmed on the real device window.** At 844×390 pt the desktop rail renders (`@media (max-width: 820px)` breakpoint in `Sidebar.css:503`), with truncated sidebar trip chips (`C4 Verifi…  3 activities`) and compressed main content; the 928×717 pt window shows the expected desktop rail, and 766×391 pt falls back to bottom nav (`c4-evidence/landscape-844x390-balances-light.png`, `wide-928x717-balances-light.png`, `landscape-expenses-loaded.png`). | Observation | Maintainer | **Open decision** — confirm whether the desktop rail is acceptable in phone landscape; if rejected, raise the mobile breakpoint/handle landscape. Not changed in v1.1.1. |
| C4-OBS-02 | **C.4 evidence gaps.** SR-01–05 were not executed (maintainer decision 2026-12-19 to wrap up at real-device mobile checks; no real screen-reader pass recorded, and iPhone Mirroring does not carry iOS VoiceOver speech). The iOS on-screen keyboard overlay was not observable through iPhone Mirroring (hardware keyboard attached), and no systematic 44-pt measurement of every control was taken. | Low (evidence gap) | Maintainer | **Open — not claimed as pass.** Recorded in MANUAL_TEST_REPORT C.4; re-run before sign-off. |

### WP1-confirmed security issues

*(None recorded yet — populated from the evidence register as issues are
confirmed. Each entry: severity, reproducible path, remediation slice,
regression test, and whether it blocks release.)*

## Decisions recorded

- 2026-12-18 (maintainer): SR-01–SR-05, VC-07/VC-09, VC-08/N-07 deferred —
  re-run after v1.1.1 UI changes; never ticked as passes in between.
- 2026-12-19 (maintainer): C.4 wrapped up at the real-iPhone mobile checks
  only. SR-01–SR-05 remain unexecuted (no real screen-reader pass recorded);
  N-07 landscape-rail acceptance decision left open. Found C4-03 (High,
  privacy — cached prior-account trips after account switch), C4-01 and C4-02
  (open) and recorded C4-OBS-01/02 — see
  [MANUAL_TEST_REPORT.md](MANUAL_TEST_REPORT.md) C.4.

## Re-test criteria

- Every fixed finding re-executes its MANUAL_TEST_PLAN case (C.1/C.2 locally
  and C.3 live) and its regression test runs in the automated suites.
- V111-05 additionally re-runs the full denied-read route matrix.
- LQ closures are labelled local/emulated and never claimed as live passes.
