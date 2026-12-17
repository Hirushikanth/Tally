# Phase 4 Manual Audit — Fix Plan

**Source:** [MANUAL_TEST_REPORT.md](MANUAL_TEST_REPORT.md) and the Phase 4
plan's candidate findings.
**Build tested:** `feat/phase4-frontend-finish` (from `Dev` at `5db76a2`).
**Branch:** `feat/phase4-frontend-finish`.
**Status:** automated audit, WP2 fixes, post-audit fixes (N-01–N-06, N-08,
SR-02) and fresh re-test complete 2026-12-17 — automated portion PASS
(28/29 cases; 0 fail, 0 partial). Maintainer screen-reader and real-device
cases remain pending. WP3/WP4/WP5/WP6 deferred items remain open.

## Decisions recorded

| Decision | Choice | Note |
|---|---|---|
| F-05 dialog unification | Split: minimal fix now (drag-safe overlay close + body scroll lock + focus not lost) in WP2; shared hook/inert unification stays WP3 | KB-12 is a major audit failure; Modal doc is WP2 task 8 |
| F-06 chained-modal focus | Confirmed FAIL (KB-05); implement WP2 | Restore to originating row/trigger |
| F-08 icons / `StateMessage` | Confirmed candidate; keep for WP3 | Before Playwright baselines |
| F-10 action hierarchy | Defer decision/implementation to WP3 | Audit confirms 6-button dense bar at 360–390 |
| F-14 theme System option | Keep as WP3/Could | Small, token/store groundwork exists |
| F-15 reduced motion | PASS — verification only, no code change | Browser verified |
| N-07 landscape rail | Accepted observation, no code change | 844×390 shows desktop rail; no overflow, modals scroll; pending real-device review |

## Prioritised defects and fixes

| Priority | Finding | Related case | Owner | Status |
|---|---|---|---|---|
| P1 Must | **F-16** avatar contrast inside selected/active chips (new) | VC-01 | WP2 | **fixed + re-tested** (`d764202`) |
| P1 Must | F-01 favicon/template asset/theme-color | VC-11 | WP2 | **fixed + re-tested** (`83162a4`) |
| P1 Must | F-02 currency-blind chart copy | BalanceChart | WP2 | **fixed** (`ce60e49`) |
| P1 Must | F-03 dead CSS classes | — | WP2 | **fixed** (`8d06373`) |
| P1 Must | F-07 skip-link target + route-change focus | KB-01, KB-11 | WP2 | **fixed + re-tested** (`6b3c5df`) |
| P1 Must | F-09 `viewport-fit=cover` + safe areas | VC-08, VC-09 | WP2 | **fixed** (`af20df7`); notched-device check pending |
| P1 Must | F-04 toast error role/duration/pause | KB-10 | WP2 | **fixed + re-tested** (`cd9c5b9`) |
| P1 Must | F-06 chained-modal focus restore (confirmed) | KB-05 | WP2 | **fixed + re-tested** (`bdc913f`) |
| P1 Must | F-05 minimal: drag-safe overlay close + scroll lock | KB-12 | WP2 | **fixed + re-tested** (`41bbbcc`) |
| P1 Verified | F-15 reduced-motion chart | VC-05 | — | PASS |
| P1 Must | N-01 modal initial Shift+Tab escape / Escape lost | KB-03, KB-04 | post-audit | **fixed + re-tested** (`07be6b3`) |
| P1 Must | N-02 focus loss after failed async modal submit | KB-08, KB-10 | post-audit | **fixed + re-tested** (`d8f9f6f`) |
| P1 Must | N-03 dark event-details amount contrast 4.36:1 | VC-01 | post-audit | **fixed + re-tested** (`d465d03`) — 7.25:1 |
| P1 Must | SR-02 background not inert/exposed in AX | SR-02 | post-audit | **fixed + re-tested** (`617f544`) |
| P2 Should | F-05 full shared dialog hook + inert | KB-03/04/12 | WP3 | inert background **fixed** (`617f544`); shared hook remains WP3 |
| P3 Minor | N-04 expense row accessible description empty | SR-03 | post-audit | **fixed + re-tested** (`72a3463`) |
| P3 Minor | N-05 identical "Record payment" button names | SR-05 | post-audit | **fixed + re-tested** (`603b8ab`) |
| P3 Minor | N-06 auth inline links <44px touch target | VC-07 | post-audit | **fixed + re-tested** (`2d38250`) |
| P3 Minor | N-08 `theme-color` followed OS media, not app theme | VC-11 | post-audit | **fixed + re-tested** (`43c7644`) |
| P3 Note | N-07 844×390 landscape shows desktop rail | VC-08 | accepted | left as-is pending real-device review |
| P2 Should | F-08 icons/StateMessage + F-13 inline styles | VC-04/11 | WP3 | pending |
| P2 Should | F-10 dashboard/expenses action hierarchy | VC-04 | WP3 (decision) | pending |
| P2 Must | F-11 automated axe coverage expansion | — | WP4 | pending |
| P3 Minor | Password toggle lacks `aria-pressed` (name changes only) | KB-09 | WP3/WP4 | logged |
| P3 Could | F-12 skeleton loading states | VC-04 | WP3/Could | pending |
| P3 Could | F-14 System theme option | VC-06 | WP3/Could | pending |
| P3 Note | Light `--tx3` on blended `--acc-dim` measures 4.43:1 (not observed on a failing rendered element in axe) | VC-01 | monitor | recorded |
