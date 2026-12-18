# Manual Test Plan — Tally v1.1.1

> **Repo path:** `docs/testing/manual/v1.1.1-release/MANUAL_TEST_PLAN.md`
> **Status:** created 2026-12-18 (WP0). Cases execute across WP0–WP6 per
> [V1.1.1_PLAN.md](../../../planning/V1.1.1_PLAN.md); results land in
> [MANUAL_TEST_REPORT.md](MANUAL_TEST_REPORT.md), confirmed issues in
> [FIX_PLAN.md](FIX_PLAN.md), and security dispositions in
> [SECURITY_REVIEW.md](SECURITY_REVIEW.md).
> Evidence kinds are recorded honestly: **local**, **emulated**, **automated**,
> **live** (deployed stack), or **provider-console** — never conflated.

## A. What you need

- Local: Node v24.22.1 (`.nvmrc` = 24), pnpm 10.33.2, local PostgreSQL 16 with
  `tally_dev` (integration/e2e gates), Playwright browsers installed.
- Deployed (only for C.3/C.4): SPA `https://tally-spa.vercel.app`, API
  `https://tally-api-f95d.onrender.com`, Neon production branch, Sentry org
  `tally-rz`; dedicated v1.1.1 test accounts/trips (never real user data).
- The v1.1.0 exceptions carried into this release: LQ-07/LQ-13/LQ-17 closures
  (C.1) and the deferred maintainer SR/VC/N-07 checks (C.4).

## B. Preparation

1. Confirm clean tree on the release branch; record commit SHA, Node version,
   and gate outputs (see README "Baseline").
2. Dedicated test data: create accounts matching
   `tally.sim.20261218-0730.<user>@example.com` conventions only for new runs;
   never write against real users. Archive test trips at the end; never delete
   journal rows.
3. All auth actions against production spaced ≥15 s (per-instance rate limits).

## C. Test cases

### C.1 WP0 — carried v1.1.0 exception closures (local/emulated only)

| Case | Procedure | Pass criteria |
|---|---|---|
| LQ-07 masked 5xx | Production-mode local backend (NODE_ENV=production) with a controlled fault injected (e.g., DB unreachable), then a genuine failing request. **No production outage, no shipped failure endpoint.** | Error response is masked (no stack/internals), includes `requestId`, and the log/Sentry event carries the detail the client does not. Record any live-observation limitation explicitly. |
| LQ-13 slow-request notice | Deterministic emulated delay >8 s on API responses (local harness), real Chromium against the local SPA. | Notice appears only after the 8 s threshold, persists while the request is slow, clears on settle/error; copy matches the documented slow-request notice. Label the evidence **emulated**, not natural cold start. |
| LQ-17 backend-stopped states | Stop only the local backend while the SPA is open on dashboard, expenses, settle, ledger. | Page-level error cards with Retry render (no fake zeroes/empty-trip copy); after restart, Retry recovers each view. |

### C.2 V111-01–08 behavioral proofs (automated + local real-browser; live replay in C.3)

Required proof per [V1.1.1_PLAN.md §4](../../../planning/V1.1.1_PLAN.md):

| ID | Case | Pass criteria |
|---|---|---|
| V111-01 | Mixed-event fixture (13 events incl. settlements/loans/repayments/refunds/adjustments over 5 shared expenses) on Expenses subtitle, sidebar chip, trip-list card | All three surfaces read "13 activities" (singular/plural correct); spending totals unchanged |
| V111-02 | Record payment with deferred POST and still-pending background refetch | Pending feedback appears before POST resolves and is never labelled success; toast + persistent inline confirmation (amount/currency) appear once after the API accepts; failure clears pending with no success surface; balances stay server-derived |
| V111-03 | Add member with unknown email and with duplicate member | API `409` body byte-identical for both (D6 preserved); UI copy offers both non-disclosing next steps; no lookup endpoint added |
| V111-04 | Empty states under role × status matrix (viewer/archived vs active writable) | Viewer/archived states contain no impossible write CTA; active writable states retain action-oriented copy; genuinely-settled vs no-activity remain distinguishable |
| V111-05 | Denied trip reads: unknown ID, cross-team, non-member, departed member across every trip read route (summary, events, balances, ledgers, settlements) | Uniform `404` with no trip data; unauthenticated stays `401`; active-member privileged ops stay `403`; archived writes stay `409` |
| V111-06 | Money display: LKR and USD, zero, negatives, large values across headers, cards, charts, ledgers, modals, toasts, empty states, validation messages | `Rs 103,000.00` / `USD 150.00` international grouping, two fraction digits, everywhere; integer minor-unit totals unchanged byte-for-byte |
| V111-07 | Adjustment input with `-1000.00` and longer signed values at 390 px, light + dark | Fully visible, no horizontal page overflow, negative sign and native spinner intact; no accessible font-size reduction |
| V111-08 | Deferred queries on dashboard summary and Expenses header | Pending shows skeleton/status (never `0`/zero-formatted amounts); error shows retry UI (never empty-trip copy); real zero only after success; cached data does not flash placeholders during background refetch |

### C.3 Live re-verification (after deploy, non-destructive)

1. Health/readiness, then a focused replay of each V111 ID on the deployed app
   with dedicated test accounts/trips (both currencies).
2. Live security checks: security/CSP headers on SPA and API, allowed +
   disallowed CORS origin, unauthenticated `401`, denied-trip `404`,
   active-role `403`, archived-write `409`, refresh/logout replay behavior,
   masked error shape.
3. Re-run the WP0 device/reader checks affected by the UI changes (C.4).
4. Leave test trips archived; document the additive data footprint.

### C.4 Deferred maintainer human checks (re-run after v1.1.1 UI changes)

SR-01–SR-05 (screen reader/keyboard), VC-07/VC-09 (real-device visual),
VC-08/N-07 (deep-link/mobile). Deferred at WP0 by maintainer decision
2026-12-18, owner: maintainer — **not** ticked as passes until re-executed
against the deployed v1.1.1 stack; record device/browser/reader versions.

## D. Recording results

Append dated sections to MANUAL_TEST_REPORT.md with the evidence kind
labelled. A failed case becomes a numbered finding in FIX_PLAN.md with owner,
severity, and re-test criteria; a pass never pre-checks a later case.
