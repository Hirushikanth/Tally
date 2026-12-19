# Manual Testing — Tally v1.1.1

Release verification artifacts for the v1.1.1 correctness, UX, and security
patch: the eight live-simulation findings (V111-01–08), the eighteen-row
security evidence register (SEC-01–18), and the carried v1.1.0 exceptions
(LQ-07/LQ-13/LQ-17, deferred SR/VC/N-07). The plan of record is
[docs/planning/V1.1.1_PLAN.md](../../../planning/V1.1.1_PLAN.md); the scope
source is
[docs/planning/V1.1.1_SCOPE.md](../../../planning/V1.1.1_SCOPE.md) and the
input simulation report at
[../v1.1.1-live-simulation/README.md](../v1.1.1-live-simulation/README.md)
(preserved as written; not re-summarized here).

## Status

- **WP0 (2026-12-18): CLOSED.** Baseline recorded under Node v24.22.1, all
  gates green, audit re-verified (same three advisory exceptions, no new).
  Maintainer decisions: SR-01–SR-05, VC-07/VC-09, VC-08/N-07 **DEFERRED**
  (re-run after v1.1.1 UI changes, before close-out); LQ-07 **PASS** (local
  controlled), LQ-13 **PASS after fix** (emulated ~8.0 s proof + auth-page
  toast gap found and fixed), LQ-17 **PASS** (local) — see
  [MANUAL_TEST_REPORT.md](MANUAL_TEST_REPORT.md) C.1 and [FIX_PLAN.md](FIX_PLAN.md) OBS-01..04.
- **WP1 (2026-12-18): CLOSED.** Both audit lanes complete; the 18-row
  register has final dispositions — **no Critical/High; three confirmed
  findings fixed with regression tests** — see
  [SECURITY_REVIEW.md](SECURITY_REVIEW.md).
- **WP2 (2026-12-18): CLOSED.** V111-05 uniform denied reads
  (`TripReadGuard`); archive-vs-write TOCTOU closed via in-transaction
  `FOR UPDATE` re-check; JWT HS256 pin + negative-token suite; DTO input
  bounds (23 tests); bootstrap wiring harness; deploy toolchain integrity
  (pinned `vercel@69.4.0`, fail-fast secrets gate, Render `autoDeploy: false`);
  SPA security-header parity; durable agent governance in SECURITY.md +
  CONTRIBUTING.md; architecture docs updated to the new read contract.
- **WP3–WP5 (2026-12-18): CLOSED.** All eight V111 findings implemented with
  focused regression tests; C.2 proofs PASS (automated/local); 30 macOS
  visual baselines intentionally refreshed.
- **Integrated pre-deploy local gates (2026-12-18): ALL GREEN.** Backend
  **23 suites / 299 tests**, frontend **56 files / 425 tests** (coverage
  94.2%/89.89%/97.19%/96.61%), bundle 566 kB raw WARN / 110.9 kB gzip,
  Playwright 128/16, 14 migrations no-op, lint + builds clean.
- **Deliberate CI dispatch (2026-12-18): GREEN — Node 24 evidence recorded.**
  Run 50273837421 SUCCESS at branch tip `e1c9c69` (backend 23/299, frontend
  56/425, coverage unchanged, fail-fast JWT proof, production-Sentry bundle
  638 kB raw / 134.7 kB gzip — WARN but under fail walls). Linux visual
  baselines verified (30 expected diffs, zero unexpected), committed
  `872b06a` signed, pushed; confirming visual run 50275909641 green with
  zero diffs. See MANUAL_TEST_REPORT evidence sections.
- **WP6 (2026-12-19): COMPLETE — v1.1.1 released.** Full sequence executed
  with maintainer confirmation at each gate: PR #51/#52 released v1.1.1 to
  production (deploy 50277040084, CI-on-main green); C.3 live verification
  28/28 security + 8/8 V111 PASS; C.4 executed on a real iPhone — found
  C4-03 (High, privacy), C4-01, C4-02; fixes committed with regression
  tests and paired baselines, CI green at `742ebf3`, deployed via PR
  #55/#56 (deploy 50472578519 at `992c7ac`, CI-on-main green). Maintainer
  close-out dispositions (2026-12-19): C4-01/02/03 accepted without a
  device re-test (not a claimed device pass); N-07 landscape acceptance,
  SR-01–05, and SEC-16/09 provider protections deferred with owners — see
  RELEASE_CHECKLIST v1.1.1 sign-off. Tag `v1.1.1` + GitHub release executed
  at close-out on the records-complete main tip.

- **C.4 real-device mobile pass (2026-12-19): EXECUTED — NOT A CLEAN PASS.**
  On the deployed v1.1.1 stack with the real iPhone 17 (iOS 27.3) through
  iPhone Mirroring on macOS 27.2.1: findings **C4-03** (High, privacy — the
  previous account's cached trips shown after sign-out/sign-in until reload),
  **C4-01** (iOS Safari auto-zoom on 14 px form inputs) and **C4-02**
  (BalanceChart amount ellipsis) opened;
  **N-07 confirmed** at 844×390 with the acceptance decision left open with
  the maintainer; archived read-only banner/no write controls, modal internal
  scroll, and outsider deep-link 404 error card verified. **SR-01–05 not
  executed** (maintainer decision to wrap up at mobile-only checks); the
  on-screen keyboard overlay is not observable through Mirroring. Provider
  console read-only checks: SEC-09 verified (scanning + push protection
  enabled, 0 alerts), SEC-13 app-owned surface verified (GitHub artifact
  downloads auth-gated; Vercel/Neon/Sentry consoles not inspected), **SEC-16
  open** (no branch protection on `main`; `Production` Environment unprotected
  and not referenced by `deploy.yml`). Tag, GitHub release and the completion
  record remain open. See MANUAL_TEST_REPORT C.4, FIX_PLAN C4 findings, and
  SECURITY_REVIEW provider-console section.
- **C.4 fix pass (2026-12-19, local commits pushed to `feat/v1.1.1`):**
  C4-03 (clear React Query cache on login/logout), C4-01 (iOS-only 16 px form
  controls) and C4-02 (narrow BalanceChart amount column) fixed with 5 new
  tests; frontend 57 files / 430 tests, lint and build green. Commits
  `d21393c` (code/tests/darwin baselines), `e7d8138` (docs), `2e6aa6a`
  (Linux baselines); Linux generation run 50468955928 produced exactly the 6
  expected 390 px PNG diffs and confirming run 50469393487 was green (128
  passed / 16 skipped, zero visual diffs). Not deployed or re-tested on the
  real iPhone — C.4 stays open.

Evidence kinds used throughout, never conflated: **local**, **emulated**,
**automated**, **live** (deployed stack), **provider-console**. Nothing is
pre-checked; deferred items stay visibly deferred.

## Artifacts

| File | Purpose |
|---|---|
| [SECURITY_REVIEW.md](SECURITY_REVIEW.md) | 18-row SEC evidence register with dispositions, severities, owners, dates |
| [MANUAL_TEST_PLAN.md](MANUAL_TEST_PLAN.md) | Case catalogue: LQ closures, V111 proofs, live re-verification, deferred human checks |
| [MANUAL_TEST_REPORT.md](MANUAL_TEST_REPORT.md) | Dated results with evidence-kind labels |
| [FIX_PLAN.md](FIX_PLAN.md) | Numbered findings, remediations, re-test criteria |
| [`wp1-lane-a-raw-audit.md`](wp1-lane-a-raw-audit.md) | Raw Lane A audit input (agent-assisted evidence collection) |
| [`wp1-lane-b-raw-audit.md`](wp1-lane-b-raw-audit.md) | Raw Lane B audit input (agent-assisted evidence collection) |

## Related

- [v1.1.1 Implementation Plan](../../../planning/V1.1.1_PLAN.md)
- [v1.1.1 Scope and Backlog](../../../planning/V1.1.1_SCOPE.md)
- [Live multi-user simulation (input)](../v1.1.1-live-simulation/README.md)
- [Security Policy](../../../../SECURITY.md)
- [Release Checklist](../../../operations/RELEASE_CHECKLIST.md)
- [Phase 5 manual testing (archived)](../../archive/testing/manual/phase-5/README.md)
