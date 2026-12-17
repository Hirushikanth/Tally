# Phase 4 Manual Audit — Fix Plan

**Source:** [MANUAL_TEST_REPORT.md](MANUAL_TEST_REPORT.md) and the Phase 4
plan's candidate findings.
**Build tested:** `feat/phase4-frontend-finish` (from `Dev` at `5db76a2`).
**Branch:** `feat/phase4-frontend-finish`.
**Status:** automated audit, WP2 fixes, post-audit fixes (N-01–N-06, N-08,
SR-02), WP3 design-system consistency, WP4 axe expansion, WP5 Tier 1
Playwright regression + real-browser axe, and WP6 docs close-out complete
2026-12-17 — automated portion PASS (28/29 cases; 0 fail, 0 partial).
Maintainer screen-reader and real-device cases remain pending. A later
post-close-out self-directed real-user walkthrough on the live local stack
(2026-12-17) found **N-09** (Add expense modal stale member/draft state,
major) and **N-10** (`1 people` copy, minor), since **fixed + re-tested** on
this branch (`b9d04ee`, `a98cf09`; full frontend suite 397 tests pass, lint
and `tsc -b` clean). Remaining deferred items are listed below (Tier 2
snapshots, optional trip-list summary, logged observations).

## Decisions recorded

| Decision | Choice | Note |
|---|---|---|
| F-05 dialog unification | Shared `useDialog` hook for `Modal` + Sidebar More sheet with focus trap/Escape/scroll lock/drag-safe overlay/inert (`d6115b4`, inert `617f544`) | WP2 minimal fix was `41bbbcc`; unified in WP3 |
| F-06 chained-modal focus | Confirmed FAIL (KB-05); restore to originating row/trigger | Fixed + re-tested (`bdc913f`) |
| F-08 icons / `StateMessage` | Implemented in WP3: inline SVG icon set, `StateMessage`, no functional emoji; category option labels plain text | `5f1805e` |
| F-10 action hierarchy | Add expense sole primary on dashboard + expenses; secondary actions in accessible **More actions** `ActionMenu`; Archive/Leave separated danger items; `permissions.ts` unchanged as sole gate | `4b9a228` |
| F-14 theme System option | Implemented: third `System` preference follows OS (live changes) with prepaint support | `cca7ba7` |
| F-15 reduced motion | PASS — verification only, no code change | Browser verified |
| N-07 landscape rail | Accepted observation, no code change | 844×390 shows desktop rail; no overflow, modals scroll; pending real-device review |
| D8 visual regression | Playwright Chromium Tier 1, API-mocked, per-platform baselines (`linux/` CI + `darwin/` local), manual-only `workflow_dispatch` workflow that uploads artifacts and never commits | See `docs/DECISIONS.md` D8 |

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
| P2 Should | F-05 full shared dialog hook + inert | KB-03/04/12 | WP3 | **fixed** (`617f544` inert, `d6115b4` shared `useDialog`) |
| P3 Minor | N-04 expense row accessible description empty | SR-03 | post-audit | **fixed + re-tested** (`72a3463`) |
| P3 Minor | N-05 identical "Record payment" button names | SR-05 | post-audit | **fixed + re-tested** (`603b8ab`) |
| P3 Minor | N-06 auth inline links <44px touch target | VC-07 | post-audit | **fixed + re-tested** (`2d38250`) |
| P3 Minor | N-08 `theme-color` followed OS media, not app theme | VC-11 | post-audit | **fixed + re-tested** (`43c7644`) |
| P3 Note | N-07 844×390 landscape shows desktop rail | VC-08 | accepted | left as-is pending real-device review |
| P2 Should | F-08 icons/StateMessage + F-13 inline styles | VC-04/11 | WP3 | **fixed** (`5f1805e` icons/StateMessage, `14eb95b` token sweep) |
| P2 Should | F-10 dashboard/expenses action hierarchy | VC-04 | WP3 | **fixed** (`4b9a228`) — Add expense primary, More actions menu, danger separated |
| P2 Must | F-11 automated axe coverage expansion | — | WP4 | **fixed** (`7206701`) — 21 new jsdom axe scans + focused tests |
| P3 Minor | Password toggle lacks `aria-pressed` (name changes only) | KB-09 | — | logged minor; left unchanged |
| P3 Could | F-12 skeleton loading states | VC-04 | WP3 | **fixed** (`14eb95b`, heading width `3f1dde8`) |
| P3 Could | F-14 System theme option | VC-06 | WP3 | **fixed** (`cca7ba7`) |
| P3 Note | WP5 real-browser axe findings: avatar/trip-row/balance-card `label-content-name-mismatch` + dark More-sheet active-trip meta contrast | WP5 axe | WP5 | **fixed + verified** (`77e3024`) — 64 Tier 1 states, 0 critical/serious |
| P3 Note | Light `--tx3` on blended `--acc-dim` measures 4.43:1 (not observed on a failing rendered element in axe) | VC-01 | monitor | recorded |
| P3 Note | `ExpensesPage` older `aria-label="View details for …"` pattern outside Tier 1 | future | monitor | noted in D8 / backlog for Tier 2 |
| P1 Must | **N-09** Add expense modal keeps stale member/draft state across opens | real-user walkthrough | post-walkthrough | **fixed + re-tested** (`b9d04ee`) — reset on open, participant sync with current members, removed-member pruning; `AddExpenseModal.test.tsx` 3 → 6 tests |
| P3 Minor | **N-10** Event details says "1 people" for a single-participant equal split | real-user walkthrough | post-walkthrough | **fixed + re-tested** (`a98cf09`) — singular `splitLabel()` copy; `eventBreakdown.test.ts` 3 tests added |

### Deferred / not done

- **WP5 Tier 2:** extra widths (360/768/1024), empty/error/loading states,
  remaining modals, forgot-password steps, expenses page, long-name stress
  fixture — deferred (Could).
- **Optional trip-list spend/count summary endpoint:** dashboard summary
  endpoint landed in Phase 3; trip-card spend/count summaries remain deferred.
- **GitHub dispatch of `visual.yml`:** workflow is manual-only and committed;
  GitHub rejects dispatch until the workflow exists on the default branch
  (`main`). Linux baselines were generated and verified locally in the matching
  Playwright Ubuntu container; dispatch/artifact verification remains post-merge.
- **Maintainer manual cases:** SR-01–SR-05, VC-07 real phone, VC-08/F-09 real
  notched landscape device, VC-09 real iOS Safari; optional VC-12 Windows
  forced-colors was quick-look only. Automated/emulated evidence is PASS.
- **Deliberate visual-diff mutation check:** not separately recorded; suite
  determinism was verified by a second full run (128 passed / 16 skipped).
- **Walkthrough findings (N-09, N-10):** discovered by a post-close-out
  self-directed real-user walkthrough on 2026-12-17 and since **fixed +
  re-tested** on this branch — N-09 in `b9d04ee` (reset on open, participant
  sync with current members, removed-member pruning, regression tests) and
  N-10 in `a98cf09` (singular `splitLabel()` copy, 3 tests added). Full
  frontend suite 397 tests pass, lint and `tsc -b` clean; no live-stack
  re-run. See the walkthrough section in
  [MANUAL_TEST_REPORT.md](MANUAL_TEST_REPORT.md) for original reproduction
  steps and evidence.
