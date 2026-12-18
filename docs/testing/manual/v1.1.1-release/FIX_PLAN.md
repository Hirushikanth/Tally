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

### WP1-confirmed security issues

*(None recorded yet — populated from the evidence register as issues are
confirmed. Each entry: severity, reproducible path, remediation slice,
regression test, and whether it blocks release.)*

## Decisions recorded

- 2026-12-18 (maintainer): SR-01–SR-05, VC-07/VC-09, VC-08/N-07 deferred —
  re-run after v1.1.1 UI changes; never ticked as passes in between.

## Re-test criteria

- Every fixed finding re-executes its MANUAL_TEST_PLAN case (C.1/C.2 locally
  and C.3 live) and its regression test runs in the automated suites.
- V111-05 additionally re-runs the full denied-read route matrix.
- LQ closures are labelled local/emulated and never claimed as live passes.
