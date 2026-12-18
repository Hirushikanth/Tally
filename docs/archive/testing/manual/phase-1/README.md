# Manual Testing — Tally v1.1 Phase 1

> **Status note (2026-12-16):** These artifacts are tracked in the Phase 2
> documentation reconciliation commit. Wording in the original plan, report, and
> fix plan about being untracked records the Phase 1 working state; fixes were
> merged via PR #31 (`45bfe53`).

Artifacts for the Phase 1 remediation manual verification (recovery hardening,
ledger/domain invariants, and security/ops hardening). All test cases were run
against a local dev stack and a local production-like Docker Compose stack —
never against a shared, staging, or production database.

## Artifacts

| File | Purpose |
|---|---|
| [MANUAL_TEST_PLAN.md](MANUAL_TEST_PLAN.md) | 36-case test plan (T1–T36), account and fixture setup, expected results, and result capture tables |
| [MANUAL_TEST_REPORT.md](MANUAL_TEST_REPORT.md) | Execution results with evidence for every case, resolved T24 failure history, and accepted boundaries |
| [FIX_PLAN.md](FIX_PLAN.md) | Findings and fixes from the run: T24 refresh-replay grace (P0), backend `dev` script (P1), T10 fixture expectation correction (P2) |

## Outcome

- **Verdict:** Ready for Phase 1 — all 36 cases pass after the fixes recorded in
  the report; backend unit (80), integration (85), e2e (49), and frontend checks
  passed on re-verification.
- **Build under test:** `feat/v1.1-phase1-remediation`, commit `9a474be` plus
  working-tree fixes (`8eab9e0`); merged to `main` in PR #31 (`45bfe53`).
- **Test date:** 2026-12-16, local environment only (Node 24, PostgreSQL 16,
  Chromium via Playwright).
- **Accepted boundaries:** enumeration via recovery question lookup (D6),
  uniform add-member failure with successful add still confirming existence,
  localStorage token storage, and no `app_runtime` role in the local Compose DB
  (triggers still enforce immutability). See the report for the full list.

## Related

- [v1.1 Phase 1 readiness plan](../../../planning/FEATURE_READINESS_PLAN.md)
- [Decisions](../../../../DECISIONS.md) — D1–D7 accepted decisions and Phase 1 divergence log
- [Release Checklist](../../../../operations/RELEASE_CHECKLIST.md) — re-baselined to v1.1.0 in Phase 2
